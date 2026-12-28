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
 */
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
export const cutById = (id) => CUTS.find((c) => c.id === id) || null;
const CUTS_OF = [0, 1, 2, 3, 4].map((s) => CUTS.filter((c) => c.style === s));

export const FACE_SHAPES = ["oval", "round", "square", "long", "heart", "diamond", "wide"];
export const EXPRESSIONS = ["calm", "smile", "grin", "smirk", "stern", "focused", "cheerful", "tired"];
export const BEARDS = ["full", "stubble", "goatee", "moustache", "vandyke", "chinstrap", "long", "boxed"];
export const NOSES = ["straight", "button", "broad", "long", "hooked", "flat", "snub"];
export const BROWS = ["flat", "arched", "thick", "thin", "angled", "soft", "joined"];
export const EYES = ["round", "almond", "narrow", "hooded", "wide", "droopy"];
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
const NO_BEARD = 0, SHADOW = BEARDS.length + 1; // beardStyle in a look: 0 none, 1.. BEARDS, last = unshaven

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
  const coded = CODE.exec(key);
  const t = coded ? withLook(rolled(coded[1]), coded[2]) : rolled(key);
  if (CACHE.size > 4000) CACHE.clear();
  CACHE.set(key, t);
  return t;
}

function withLook(t, code) {
  const v = {};
  CODED.forEach((k, i) => (v[k] = parseInt(code[i], 36)));
  const at = (arr, i, old) => arr[i] ?? old;
  const cut = at(CUTS, v.cut, CUTS[6]), skin = at(SKIN, v.skin, t.skin), hair = at(HAIR, v.hair, t.hair);
  const beard = v.beardStyle > NO_BEARD && v.beardStyle < SHADOW;
  return {
    ...t, skin, tone: skin, hair, hairTone: hair, cut: cut.id, mesh: cut.mesh, hairStyle: cut.style,
    beard, beardStyle: beard ? BEARDS[v.beardStyle - 1] : null, shadow: v.beardStyle === SHADOW,
    expression: at(EXPRESSIONS, v.expression, t.expression), shape: at(FACE_SHAPES, v.shape, t.shape),
    eyes: at(EYES, v.eyes, t.eyes), brows: at(BROWS, v.brows, t.brows), nose: at(NOSES, v.nose, t.nose),
  };
}

/** A seed's look as the picker's choices (indices into the lists above). */
export function lookDetail(seed) {
  const t = faceTraits(seed), i = (arr, v) => Math.max(0, arr.indexOf(v));
  return {
    skin: i(SKIN, t.skin), hair: i(HAIR, t.hair), hairStyle: t.hairStyle, beard: t.beard,
    cut: i(CUTS, cutById(t.cut)), beardStyle: t.beard ? i(BEARDS, t.beardStyle) + 1 : t.shadow ? SHADOW : NO_BEARD,
    expression: i(EXPRESSIONS, t.expression), shape: i(FACE_SHAPES, t.shape), eyes: i(EYES, t.eyes), brows: i(BROWS, t.brows), nose: i(NOSES, t.nose),
  };
}

/**
 * The seed that draws a look. Only { skin, hair, hairStyle, beard } are needed;
 * whatever else is missing is filled in from the salt.
 */
export function lookSeed(look = {}, salt = "cp") {
  const d = lookDetail(salt), h = hashSeed(salt);
  const style = look.hairStyle ?? CUTS[look.cut]?.style ?? 1, family = CUTS_OF[style] || CUTS_OF[1];
  const v = { ...d, skin: 0, hair: 0 };
  CODED.forEach((k) => { if (look[k] != null) v[k] = look[k]; });
  if (look.cut == null || CUTS[look.cut]?.style !== style) v.cut = CUTS.indexOf(family[h % family.length]);
  if (look.beardStyle == null) v.beardStyle = look.beard ? 1 + (h % BEARDS.length) : NO_BEARD;
  return `${salt}_L${CODED.map((k) => (v[k] | 0).toString(36)).join("")}`;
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
