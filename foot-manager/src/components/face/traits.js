/**
 * traits.js — what a player looks like, worked out from a seed (their id).
 * The same seed always gives the same face, on every screen and in the 3D
 * match view.
 *
 * Skin, hair colour, hair style (one of five families) and beard come from
 * the seed exactly as they always have, because players created in older
 * saves are stored as a seed that was searched for to match their look.
 * Everything else here is detail on top: the actual cut, face shape, eyes,
 * brows, nose, mouth, expression, facial hair, marks. A look chosen now is
 * written into the seed (lookSeed below).
 *
 * There is more to choose from than anybody is born with: what comes after
 * the first list of each kind (MORE) is never rolled, or every face in the
 * game would change. Append only: a look is stored as places in these lists.
 */
import { CROWNS } from "./crown";

export const SKIN = ["#F5D0B5", "#E8B894", "#D49A6A", "#B97A4E", "#8D5A3B", "#5E3A24"];
export const HAIR = ["#1B1410", "#3B2A1E", "#6B4A2E", "#A8743F", "#D9B26F", "#2B2B2B", "#8C2F1B"];
const SHIRTS = ["#00E08A", "#4DA3FF", "#FF5C7A", "#FFC94A", "#A78BFA", "#FFA53D"];

/** Every haircut: its family (faceTraits().hairStyle) and the 3D shape it uses (world3d/figure.js). */
export const CUTS = [
  { id: "buzz", name: "Buzz cut", style: 0, mesh: "buzz" },
  { id: "induction", name: "Shaved", style: 0, mesh: "buzz" },
  { id: "skinFade", name: "Skin fade", style: 0, mesh: "fade" },
  { id: "recedingBuzz", name: "Receding", style: 0, mesh: "buzz" },
  { id: "mohawk", name: "Mohawk", style: 0, mesh: "mohawk" },
  { id: "lineUp", name: "Line-up", style: 0, mesh: "fade" },
  { id: "short", name: "Short", style: 1, mesh: "short" },
  { id: "sidePart", name: "Side part", style: 1, mesh: "short" },
  { id: "crop", name: "French crop", style: 1, mesh: "short" },
  { id: "curtains", name: "Curtains", style: 1, mesh: "curtains" },
  { id: "slick", name: "Slicked back", style: 1, mesh: "short" },
  { id: "mop", name: "Mop top", style: 1, mesh: "curtains" },
  { id: "long", name: "Long", style: 1, mesh: "long" },
  { id: "quiff", name: "Quiff", style: 2, mesh: "quiff" },
  { id: "spiky", name: "Spiky", style: 2, mesh: "quiff" },
  { id: "pompadour", name: "Pompadour", style: 2, mesh: "quiff" },
  { id: "fauxHawk", name: "Faux hawk", style: 2, mesh: "mohawk" },
  { id: "undercut", name: "Undercut", style: 2, mesh: "fade" },
  { id: "bun", name: "Top knot", style: 2, mesh: "bun" },
  { id: "ponytail", name: "Ponytail", style: 2, mesh: "ponytail" },
  { id: "afro", name: "Afro", style: 3, mesh: "afro" },
  { id: "locs", name: "Locs", style: 3, mesh: "locs" },
  { id: "cornrows", name: "Cornrows", style: 3, mesh: "buzz" },
  { id: "highTop", name: "High top", style: 3, mesh: "fade" },
  { id: "twists", name: "Twists", style: 3, mesh: "locs" },
  { id: "curlyFade", name: "Curly fade", style: 3, mesh: "fade" },
  { id: "curls", name: "Loose curls", style: 3, mesh: "afro" },
  { id: "bald", name: "Bald", style: 4, mesh: "none" },
  { id: "stubbleHead", name: "Close shave", style: 4, mesh: "none" },
  { id: "horseshoe", name: "Thin on top", style: 4, mesh: "none" },
];
const BORN_CUTS = CUTS.length;
CUTS.push(
  { id: "waves", name: "Waves", style: 0, mesh: "buzz" },
  { id: "burst", name: "Curly mohawk", style: 0, mesh: "mohawk" },
  { id: "bowl", name: "Bowl cut", style: 1, mesh: "curtains" },
  { id: "fringe", name: "Messy fringe", style: 1, mesh: "curtains" },
  { id: "mullet", name: "Mullet", style: 1, mesh: "mullet" },
  { id: "shoulder", name: "Shoulder waves", style: 1, mesh: "long" },
  { id: "tucked", name: "Long, swept back", style: 1, mesh: "long" },
  { id: "combOver", name: "Comb-over fade", style: 2, mesh: "fade" },
  { id: "halfUp", name: "Half up", style: 2, mesh: "halfUp" },
  { id: "braidBack", name: "Braided back", style: 3, mesh: "ponytail" },
  { id: "boxBraids", name: "Box braids", style: 3, mesh: "locs" },
  { id: "tiedLocs", name: "Tied locs", style: 3, mesh: "topLocs" },
  { id: "puff", name: "Afro puff", style: 3, mesh: "puff" },
  { id: "shortAfro", name: "Short afro", style: 3, mesh: "shortAfro" },
);
export const cutById = (id) => CUTS.find((c) => c.id === id) || null;
const CUTS_OF = [0, 1, 2, 3, 4].map((s) => CUTS.filter((c, i) => c.style === s && i < BORN_CUTS));

export const FACE_SHAPES = ["oval", "round", "square", "long", "heart", "diamond", "wide"];
export const EXPRESSIONS = ["calm", "smile", "grin", "smirk", "stern", "focused", "cheerful", "tired"];
export const BEARDS = ["full", "stubble", "goatee", "moustache", "vandyke", "chinstrap", "long", "boxed"];
export const NOSES = ["straight", "button", "broad", "long", "hooked", "flat", "snub"];
export const BROWS = ["flat", "arched", "thick", "thin", "angled", "soft", "joined"];
export const EYES = ["round", "almond", "narrow", "hooded", "wide", "droopy"];
// ── More to choose from (never rolled) ───────────────────────────────────────
export const SKINS = [...SKIN, "#FBE3D2", "#C98A5A", "#A5683F", "#452A1A"];
export const HAIRS = [...HAIR, "#0B0B0D", "#6E2C1A", "#B5562B", "#C2924F", "#EDDFB4", "#8E8A80", "#C9CCD1", "#D22B2B", "#E86FA8", "#7A4FC0", "#2F6BD8", "#2FA36B"];
export const SHAPES = [...FACE_SHAPES, "narrow", "strong", "soft", "hollow"];
export const MOODS = [...EXPRESSIONS, "proud", "wink", "doubtful", "laughing"];
export const ALL_NOSES = [...NOSES, "pointed", "broken", "bulb", "wideFlat"];
export const ALL_BROWS = [...BROWS, "bushy", "short", "straight", "sloping"];
export const ALL_EYES = [...EYES, "cat", "deep", "big", "sleepy"];
/** Facial hair by its number in a look: none, the eight that are rolled, a day's growth, and the rest. */
export const FACIAL = [null, ...BEARDS, "shadow", "heavyStubble", "mutton", "handlebar", "pencil", "horseshoe", "soulpatch", "balbo", "braided", "ducktail"];
export const IRISES = ["#3A2414", "#4A2E1C", "#6B4A2A", "#8A5A2B", "#B07A2A", "#4F6B3A", "#2E8B6F", "#3F6E93", "#7FB2D6", "#7D8A93"];
export const BOOT_COLORS = ["#F2F4F5", "#15181C", "#E8432E", "#F5D320", "#29B6D8", "#9BE22D", "#E83E8C", "#2C4BD8", "#FF7A1A", "#7A3FD0", "#C9A23A", "#7A1626", "#11806A", "#B8C2CF"];
export const SHIRT_COLORS = [...SHIRTS, "#F2F4F5", "#1B2028", "#C8102E", "#1D4ED8", "#0F766E", "#F97316"];
/** What's worn round the head: [name, colour (null = the shirt's), thin]. */
export const BANDS = [["None"], ["Shirt colour", null], ["White", "#F2F4F5"], ["Black", "#15181C"], ["Red", "#D22B2B"], ["Blue", "#2C6BD8"], ["Yellow", "#F5D320"], ["Thin black", "#15181C", 1], ["Thin white", "#F2F4F5", 1]];
export const EARRINGS = [["None"], ["Gold stud", "#E8D27A"], ["Silver stud", "#D5DBE2"], ["Diamond", "#E9F7FF"], ["Gold hoop", "#E8C24A", 1], ["Silver hoop", "#CDD4DC", 1], ["Black plug", "#15181C", 2]];
export const SCARS = [null, "brow", "cheek", "chin", "lip", "forehead", "jaw"];
export const MOLES = [null, "right", "left", "lip", "chin", "two"];
export const INKS = ["None", "Left arm", "Right arm", "Both arms", "Leg", "Arms and leg"];
export const NECK_INKS = ["None", "Stars", "Script", "Rose", "Lines"];
export const GLASSES = [["None"], ["Clear", "#DDE6EE"], ["Black", "#15181C"], ["Red", "#D22B2B"]];
export const SLEEVES = ["As the kit", "Short", "Long", "White base layer", "Black base layer"];
export const SOCKS = ["Normal", "Rolled down", "Over the knee"];
export const GLOVES = [["None"], ["Black", "#15181C"], ["White", "#E9ECEF"], ["Red", "#D22B2B"], ["Blue", "#2C4BD8"]];
export const TAPES = [["None"], ["White, left", "#F2F4F5", "l"], ["White, right", "#F2F4F5", "r"], ["White, both", "#F2F4F5", "lr"], ["Black, left", "#15181C", "l"], ["Black, both", "#15181C", "lr"], ["Red, both", "#D22B2B", "lr"]];
export const HEIGHT = [160, 206];

const IRIS = ["#4A2E1C", "#4A2E1C", "#3A2414", "#6B4A2A", "#4F6B3A", "#3F6E93", "#7D8A93", "#8A5A2B"];

export function hashSeed(seed) {
  const s = String(seed ?? "x");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** A second, well-mixed run of numbers from the same seed. */
function dice(h) {
  let a = (h ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (arr, h, shift) => arr[(h >>> shift) % arr.length];
const from = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];

const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
export function mixHex(a, b, t) {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const c = (s) => ((p >> s) & 255) + (((q >> s) & 255) - ((p >> s) & 255)) * t;
  return `#${hex2(c(16))}${hex2(c(8))}${hex2(c(0))}`;
}

/**
 * A chosen look is written into the seed itself: "<salt>_L" and one letter for
 * each of these. Everything not listed comes from the salt, as for any player.
 */
const CODED = ["skin", "hair", "cut", "beardStyle", "expression", "shape", "eyes", "brows", "nose"];
const CODE = new RegExp(`^(.*)_L([0-9a-z]{${CODED.length}})$`);
const NO_BEARD = 0, SHADOW = BEARDS.length + 1; // beardStyle in a look: a place in FACIAL

/**
 * The rest of what can be chosen, written "<salt>_K": the nine above (two
 * letters for the cut), then these in this order, one letter each (`w`: two),
 * z where nothing was chosen and he's as he was born. New ones go at the end:
 * a shorter code is an older look.
 *   n: how many there are · set(t, i): puts it on him · of(t): which he has
 */
const STEPS = [-0.35, 0.1, 0.5, 0.9, 1.35]; // (a little beyond what anybody is born with, at both ends)
const nearest = (v) => STEPS.reduce((a, x, i) => (Math.abs(x - v) < Math.abs(STEPS[a] - v) ? i : a), 0);
const size = (id) => ({ id, n: 5, set: (t, i) => (t[id] = STEPS[i]), of: (t) => nearest(t[id]) });
const EXTRAS = [
  { id: "beardTone", n: HAIRS.length + 1, set: (t, i) => i && (t.beardTone = HAIRS[i - 1]), of: () => 0 },
  { id: "browTone", n: HAIRS.length + 1, set: (t, i) => i && (t.browTone = HAIRS[i - 1]), of: () => 0 },
  { id: "iris", n: IRISES.length, set: (t, i) => (t.iris = IRISES[i]), of: (t) => IRISES.indexOf(t.iris) },
  ...["eyeSize", "eyeGap", "browLift", "noseSize", "mouth", "lips", "jaw", "cheek", "ears"].map(size),
  { id: "part", n: 2, set: (t, i) => (t.flip = i === 1), of: (t) => (t.flip ? 1 : 0) },
  { id: "grey", n: 4, set: (t, i) => i && ((t.hairTone = mixHex(t.hairTone, "#BFC2C6", [0, 0.28, 0.56, 0.9][i])), (t.greyed = i)), of: (t) => t.greyed || 0 },
  { id: "age", n: 5, set: (t, i) => ((t.lines = [0, 0.3, 0.7, 1, 1.5][i]), (t.aged = i)), of: (t) => t.aged ?? (t.lines > 0.55 ? 2 : t.lines > 0 ? 1 : 0) },
  { id: "freckles", n: 3, set: (t, i) => ((t.freckles = i > 0), (t.manyFreckles = i > 1)), of: (t) => (t.manyFreckles ? 2 : t.freckles ? 1 : 0) },
  { id: "scar", n: SCARS.length, set: (t, i) => (t.scar = SCARS[i]), of: (t) => Math.max(0, SCARS.indexOf(t.scar)) },
  { id: "mole", n: MOLES.length, set: (t, i) => ((t.mole = i > 0), (t.moleAt = MOLES[i])), of: (t) => (!t.mole ? 0 : t.moleAt ? MOLES.indexOf(t.moleAt) : t.flip ? 2 : 1) },
  { id: "browSlit", n: 4, set: (t, i) => ((t.browSlit = i > 0), (t.slitAt = i)), of: (t) => (t.browSlit ? t.slitAt || 1 : 0) },
  { id: "earring", n: EARRINGS.length, set: (t, i) => ((t.earring = i > 0), (t.ring = i)), of: (t) => (t.earring ? t.ring || 1 : 0) },
  { id: "earSide", n: 3, set: (t, i) => (t.ringSide = i), of: (t) => t.ringSide ?? (t.flip ? 0 : 1) },
  { id: "headband", n: BANDS.length, set: (t, i) => ((t.headband = i > 0), (t.band = i)), of: (t) => (t.headband ? t.band || 1 : 0) },
  { id: "glasses", n: GLASSES.length, set: (t, i) => (t.glasses = i), of: (t) => t.glasses || 0 },
  { id: "strip", n: 2, set: (t, i) => (t.strip = i), of: (t) => t.strip || 0 },
  { id: "neckInk", n: NECK_INKS.length, set: (t, i) => (t.neckInk = i), of: (t) => t.neckInk || 0 },
  { id: "ink", n: INKS.length, set: (t, i) => (t.ink = i), of: (t) => t.ink || 0 },
  { id: "shirt", n: SHIRT_COLORS.length, set: (t, i) => (t.shirt = SHIRT_COLORS[i]), of: (t) => SHIRT_COLORS.indexOf(t.shirt) },
  { id: "build", n: 5, set: (t, i) => ((t.build = STEPS[i]), (t.buildSet = i)), of: (t) => nearest(t.build) },
  { id: "height", w: 2, n: HEIGHT[1] + 1, set: (t, i) => i >= HEIGHT[0] && (t.height = i), of: (t) => t.height || null },
  { id: "boots", n: BOOT_COLORS.length + 1, set: (t, i) => i && (t.boots = BOOT_COLORS[i - 1]), of: () => 0 },
  { id: "sleeves", n: SLEEVES.length, set: (t, i) => (t.sleeves = i), of: () => 0 },
  { id: "socks", n: SOCKS.length, set: (t, i) => (t.socks = i), of: () => 0 },
  { id: "gloves", n: GLOVES.length, set: (t, i) => (t.gloves = i), of: () => 0 },
  { id: "tape", n: TAPES.length, set: (t, i) => (t.tape = i), of: () => 0 },
  // (from here on only written when chosen: a look without them keeps the code it had)
  { id: "crown", late: true, n: CROWNS.length, set: (t, i) => (t.crown = i), of: () => 0 },
  { id: "crownHigh", late: true, n: 5, set: (t, i) => (t.crownHigh = i), of: () => 2 },
];
export const EXTRA_IDS = EXTRAS.map((x) => x.id);
const FULL = /^(.*)_K([0-9a-z]{10,})$/;
/** What a seed is made of before anything was chosen for it (an id without its look). */
export const faceSalt = (seed) => String(seed ?? "x").replace(/_(L[0-9a-z]{9}|K[0-9a-z]{10,})$/, "");
/** "_K" code → the choices in it. */
function readFull(code) {
  const v = {};
  let at = 0;
  const take = (w) => code.slice(at, (at += w));
  CODED.forEach((k) => (v[k] = parseInt(take(k === "cut" ? 2 : 1), 36)));
  EXTRAS.forEach((x) => {
    const c = take(x.w || 1);
    if (c.length === (x.w || 1) && !/^z+$/.test(c) && parseInt(c, 36) < x.n) v[x.id] = parseInt(c, 36);
  });
  return v;
}

const CACHE = new Map();
const ALIAS = new Map();
/** A player whose looks were changed later (a player career): his id is drawn as this seed from now on. */
export function setFaceAlias(id, seed, { quiet = false } = {}) {
  const key = String(id), next = seed && String(seed) !== key ? String(seed) : undefined;
  if (ALIAS.get(key) === next) return;
  if (next) ALIAS.set(key, next);
  else ALIAS.delete(key);
  if (!quiet) LISTENERS.forEach((f) => f());
}
const LISTENERS = new Set();
/** The seed an id is drawn from now, and word when one changes (UI.PlayerFace). */
export const faceSeed = (id) => ALIAS.get(String(id)) || id;
export const onFaces = (f) => {
  LISTENERS.add(f);
  return () => LISTENERS.delete(f);
};
/** Everything about a seed's face. */
export function faceTraits(seed) {
  const own = String(seed ?? "x"), key = ALIAS.get(own) || own;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const coded = CODE.exec(key), full = !coded && FULL.exec(key);
  const t = coded ? withLook(rolled(coded[1]), Object.fromEntries(CODED.map((k, i) => [k, parseInt(coded[2][i], 36)]))) : full ? dressed(rolled(full[1]), readFull(full[2])) : rolled(key);
  if (CACHE.size > 4000) CACHE.clear();
  CACHE.set(key, t);
  return t;
}

/** The nine, and everything else that was chosen. */
function dressed(t0, v) {
  const t = { ...withLook(t0, v), chosen: true };
  EXTRAS.forEach((x) => v[x.id] != null && x.set(t, v[x.id]));
  return t;
}
function withLook(t, v) {
  const at = (arr, i, old) => arr[i] ?? old;
  const cut = at(CUTS, v.cut, CUTS[6]), skin = at(SKINS, v.skin, t.skin), hair = at(HAIRS, v.hair, t.hair);
  const beard = v.beardStyle > NO_BEARD && v.beardStyle !== SHADOW && !!FACIAL[v.beardStyle];
  return {
    ...t, skin, tone: skin, hair, hairTone: hair, cut: cut.id, mesh: cut.mesh, hairStyle: cut.style,
    beard, beardStyle: beard ? FACIAL[v.beardStyle] : null, shadow: v.beardStyle === SHADOW,
    expression: at(MOODS, v.expression, t.expression), shape: at(SHAPES, v.shape, t.shape),
    eyes: at(ALL_EYES, v.eyes, t.eyes), brows: at(ALL_BROWS, v.brows, t.brows), nose: at(ALL_NOSES, v.nose, t.nose),
  };
}

/** A seed's look as the picker's choices (indices into the lists above). */
export function lookDetail(seed) {
  const t = faceTraits(seed), i = (arr, v) => Math.max(0, arr.indexOf(v)), own = String(seed ?? "x"), full = FULL.exec(ALIAS.get(own) || own);
  const base = {
    skin: i(SKINS, t.skin), hair: i(HAIRS, t.hair), hairStyle: t.hairStyle, beard: t.beard,
    cut: i(CUTS, cutById(t.cut)), beardStyle: t.beard ? i(FACIAL, t.beardStyle) : t.shadow ? SHADOW : NO_BEARD,
    expression: i(MOODS, t.expression), shape: i(SHAPES, t.shape), eyes: i(ALL_EYES, t.eyes), brows: i(ALL_BROWS, t.brows), nose: i(ALL_NOSES, t.nose),
  };
  return full ? { ...base, ...Object.fromEntries(Object.entries(readFull(full[2])).filter(([k]) => EXTRA_IDS.includes(k))), v: 2 } : base;
}
/** Every choice as it stands, the ones nobody made read off his face: { id: number }. */
export function lookNow(look, salt) {
  const t = faceTraits(lookSeed(look, salt));
  return { ...look, ...Object.fromEntries(EXTRAS.map((x) => [x.id, look[x.id] ?? x.of(t)])) };
}
/** The same look? (choices nobody made don't count) */
export const sameLook = (a = {}, b = {}) => [...CODED, ...EXTRA_IDS].every((k) => (a[k] ?? null) === (b[k] ?? null));

/**
 * The seed that draws a look. Only { skin, hair, hairStyle, beard } are needed;
 * whatever else is missing is filled in from the salt. (A look with nothing
 * beyond the nine keeps the short code older saves have, and so the same face.)
 */
export function lookSeed(look = {}, salt = "cp") {
  const d = lookDetail(salt), h = hashSeed(salt);
  const style = look.hairStyle ?? CUTS[look.cut]?.style ?? 1, family = CUTS_OF[style] || CUTS_OF[1];
  const v = { ...d, skin: 0, hair: 0 };
  CODED.forEach((k) => { if (look[k] != null) v[k] = look[k]; });
  if (look.cut == null || CUTS[look.cut]?.style !== style) v.cut = CUTS.indexOf(family[h % family.length]);
  if (look.beardStyle == null) v.beardStyle = look.beard ? 1 + (h % BEARDS.length) : NO_BEARD;
  const full = look.v === 2 || EXTRA_IDS.some((k) => look[k] != null) || v.cut >= BORN_CUTS;
  if (!full) return `${salt}_L${CODED.map((k) => (v[k] | 0).toString(36)).join("")}`;
  const written = EXTRAS.slice(0, 1 + EXTRAS.reduce((a, x, i) => (!x.late || look[x.id] != null ? i : a), 0));
  const code = (n, w = 1) => (n | 0).toString(36).padStart(w, "0").slice(-w);
  return `${salt}_K${CODED.map((k) => code(v[k], k === "cut" ? 2 : 1)).join("")}${written.map((x) => (look[x.id] == null ? "z".repeat(x.w || 1) : code(look[x.id], x.w))).join("")}`;
}

/** A whole look at random: what people are born with mostly, and now and then something louder. r() = 0..1 */
export function randomLook(r = Math.random) {
  const n = (k) => Math.floor(r() * k), rare = (p, k) => (r() < p ? 1 + n(k - 1) : 0), skin = n(SKINS.length), dark = [3, 4, 5, 8, 9].includes(skin), cut = n(CUTS.length);
  const hair = r() < 0.08 ? n(HAIRS.length) : dark ? [0, 1, 5, 7][n(4)] : [0, 1, 2, 3, 4, 5, 6, 8, 9, 10][n(10)], age = r() < 0.7 ? 0 : 1 + n(3);
  const look = {
    v: 2, skin, hair, cut, hairStyle: CUTS[cut].style, beardStyle: r() < 0.45 ? 0 : 1 + n(FACIAL.length - 1), expression: n(MOODS.length), shape: n(SHAPES.length), eyes: n(ALL_EYES.length), brows: n(ALL_BROWS.length), nose: n(ALL_NOSES.length),
    iris: dark ? n(4) : n(IRISES.length), age, grey: age > 1 ? rare(0.4, 4) : 0, part: n(2), freckles: dark ? 0 : rare(0.25, 3), scar: rare(0.1, SCARS.length), mole: rare(0.15, MOLES.length), browSlit: rare(0.08, 4),
    earring: rare(0.2, EARRINGS.length), earSide: n(3), headband: rare(0.12, BANDS.length), glasses: rare(0.04, GLASSES.length), strip: r() < 0.06 ? 1 : 0, neckInk: rare(0.1, NECK_INKS.length), ink: rare(0.35, INKS.length),
    build: n(5), height: Math.round(181 + (r() + r() + r() - 1.5) * 17), boots: 1 + n(BOOT_COLORS.length), sleeves: r() < 0.55 ? 0 : 1 + n(4), socks: r() < 0.7 ? 0 : 1 + n(2), gloves: rare(0.15, GLOVES.length), tape: rare(0.25, TAPES.length),
  };
  ["eyeSize", "eyeGap", "browLift", "noseSize", "mouth", "lips", "jaw", "cheek", "ears"].forEach((k) => (look[k] = Math.min(4, Math.floor((r() + r()) * 2.5))));
  look.beard = look.beardStyle > 0 && look.beardStyle !== SHADOW;
  // The top of his head: mostly as anybody's, now and then a milder one of the shapes (the rest are only ever chosen)
  if (r() < 0.3) look.crown = [1, 2, 5, 6][n(4)];
  if (r() < 0.3) look.crownHigh = r() < 0.5 ? 1 : 3;
  return look;
}

function rolled(key) {
  const h = hashSeed(key), r = dice(h);
  const si = h % SKIN.length, skin = SKIN[si], hair = pick(HAIR, h, 4), hairStyle = (h >>> 8) % 5;
  const beard = (h >>> 12) % 4 === 0;
  const cut = from(CUTS_OF[hairStyle], r());
  // No two complexions quite the same: a step towards the next tone, warmer or cooler
  const next = SKIN[Math.max(0, Math.min(SKIN.length - 1, si + (r() < 0.5 ? -1 : 1)))];
  const tone = mixHex(mixHex(skin, next, r() * 0.42), r() < 0.5 ? "#E8956A" : "#C9A07A", r() * 0.10);
  const age = r(); // how lined the face is
  // Fair hair is rarer on darker skin: most grow in dark
  const natural = si >= 3 && [2, 3, 4, 6].includes(HAIR.indexOf(hair)) && r() < 0.85;
  return {
    hash: h, skin, hair, hairStyle, beard, shirt: pick(SHIRTS, h, 16),
    tone, hairTone: mixHex(natural ? HAIR[(h >>> 20) % 2] : hair, r() < 0.5 ? "#000000" : "#C98F55", r() * 0.16),
    cut: cut.id, mesh: cut.mesh,
    shape: from(FACE_SHAPES, r()), jaw: r(), cheek: r(),
    eyes: from(EYES, r()), eyeGap: r(), eyeSize: r(), iris: si >= 3 ? IRIS[Math.floor(r() * 4)] : from(IRIS, r()),
    brows: from(BROWS, r()), browLift: r(),
    nose: from(NOSES, r()), noseSize: r(),
    mouth: r(), lips: si >= 3 ? 0.45 + r() * 0.55 : r() * 0.75,
    expression: from(EXPRESSIONS, r()),
    beardStyle: beard ? from(BEARDS, r()) : (r(), null),
    shadow: !beard && r() < 0.3, // a day without a shave
    ears: r(), lines: age > 0.72 ? (age - 0.72) / 0.28 : 0,
    freckles: si <= 1 && r() < 0.28, scar: r() < 0.07 ? (r() < 0.5 ? "brow" : "cheek") : (r(), null),
    mole: r() < 0.09, browSlit: r() < 0.06, earring: r() < 0.07, headband: (cut.id === "long" || cut.id === "curls" || cut.id === "locs") && r() < 0.35,
    build: r(), // how broad they are in the 3D view
    flip: r() < 0.5,
  };
}
