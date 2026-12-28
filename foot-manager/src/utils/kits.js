/**
 * kits.js — club kits (home / away / keeper) and the "Club Look" rules.
 *
 * Kit spec (plain JSON, stored on a team as team.kits = { home, away, keeper }
 * once the manager designs one; every other club gets a deterministic set
 * from its colours via teamKits(team)):
 *
 *   {
 *     pattern: "plain" | "stripes" | … (crest.PATTERNS),
 *     primary, secondary,                       shirt colours
 *     sleeves: { length: "short" | "long", color, cuff },   cuff = hex | null
 *     collar:  { style: "crew" | "vneck" | "polo" | "grandad" | "none", color },
 *     shorts:  { color, trim },
 *     socks:   { color, trim, style: "plain" | "top" | "hoops" },
 *     number:  { color, outline, font: "block" | "classic" | "modern" },  outline = hex | null
 *   }
 *
 * Clashes use a perceptual distance (crest.deltaE, CIE76) between how the
 * kits read from a distance (primary mixed with the pattern's second colour).
 */
import { hashStr } from "./fictional";
import {
  normHex, deltaE, mixHex, shadeHex, brightness, readableOn, PATTERN_IDS, PATTERN_COVER,
  generatedCrestSpec, crestBaseColor, crestColours, normalizeCrest, PATTERNS,
} from "./crest";
import { moneyScale, niceMoney } from "./clubScale";
import { clubPattern } from "../data/clubPatterns";

export const SLEEVE_LENGTHS = ["short", "long"];
export const COLLAR_STYLES = [
  { id: "crew", label: "Crew" },
  { id: "vneck", label: "V-neck" },
  { id: "polo", label: "Polo" },
  { id: "grandad", label: "Grandad" },
  { id: "none", label: "None" },
];
export const SOCK_STYLES = [
  { id: "plain", label: "Plain" },
  { id: "top", label: "Top band" },
  { id: "hoops", label: "Hoops" },
];
export const NUMBER_FONTS = [
  { id: "block", label: "Block" },
  { id: "classic", label: "Classic" },
  { id: "modern", label: "Modern" },
];
export const KIT_SLOTS = ["home", "away", "keeper"];

/** Kits read as the same colour below this distance (outfield vs outfield). */
export const CLASH_DE = 30;
/** A keeper must stand out from both outfield kits by at least this much. */
export const KEEPER_MIN_DE = 30;

/** Bright keeper colours, tried in a club-specific order. */
export const KEEPER_COLORS = ["#C6FF00", "#FFD23F", "#FF7F11", "#2EC4B6", "#7B2CBF", "#111111", "#9E9E9E", "#FF4FA3", "#00B4D8", "#1B998B", "#F4F4F4", "#E63946"];

const pick = (arr, n) => arr[Math.abs(n) % arr.length];

// ─────────────────────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────────────────────
export function normalizeKit(k, fallback = {}) {
  const f = fallback || {};
  const src = k && typeof k === "object" ? k : {};
  const primary = normHex(src.primary, normHex(f.primary, "#1D4F9C"));
  const secondary = normHex(src.secondary, normHex(f.secondary, readableOn(primary)));
  const sl = src.sleeves || f.sleeves || {};
  const co = src.collar || f.collar || {};
  const sh = src.shorts || f.shorts || {};
  const so = src.socks || f.socks || {};
  const nu = src.number || f.number || {};
  const shortsColor = normHex(sh.color, primary);
  return {
    pattern: PATTERN_IDS.includes(src.pattern) ? src.pattern : PATTERN_IDS.includes(f.pattern) ? f.pattern : "plain",
    primary,
    secondary,
    sleeves: {
      length: SLEEVE_LENGTHS.includes(sl.length) ? sl.length : "short",
      color: normHex(sl.color, primary),
      cuff: sl.cuff === null ? null : normHex(sl.cuff, null),
    },
    collar: {
      style: COLLAR_STYLES.some((c) => c.id === co.style) ? co.style : "crew",
      color: normHex(co.color, secondary),
    },
    shorts: { color: shortsColor, trim: normHex(sh.trim, secondary) },
    socks: {
      color: normHex(so.color, shortsColor),
      trim: normHex(so.trim, secondary),
      style: SOCK_STYLES.some((s) => s.id === so.style) ? so.style : "top",
    },
    number: {
      color: normHex(nu.color, readableOn(primary)),
      outline: nu.outline === null ? null : normHex(nu.outline, null),
      font: NUMBER_FONTS.some((x) => x.id === nu.font) ? nu.font : "block",
    },
  };
}

export function normalizeKits(kits, fallback = null) {
  const fb = fallback || {};
  const k = kits && typeof kits === "object" ? kits : {};
  return {
    home: normalizeKit(k.home, fb.home),
    away: normalizeKit(k.away, fb.away || { primary: "#F4F4F4" }),
    keeper: normalizeKit(k.keeper, fb.keeper || { primary: "#C6FF00", secondary: "#111111" }),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Clash checks
// ─────────────────────────────────────────────────────────────────────────────
/** The colour a shirt reads as from a distance. */
export function kitAppearance(kit) {
  if (!kit) return "#808080";
  const cover = PATTERN_COVER[kit.pattern] || 0;
  return cover ? mixHex(kit.primary, kit.secondary, cover) : normHex(kit.primary, "#808080");
}
/** Smallest perceptual distance between two shirts (primary and overall look). */
export function kitDistance(a, b) {
  if (!a || !b) return 999;
  return Math.min(deltaE(kitAppearance(a), kitAppearance(b)), deltaE(a.primary, b.primary) + 8);
}
export const kitsClash = (a, b) => kitDistance(a, b) < CLASH_DE;

/** Distance of a keeper shirt from an outfield shirt. */
export function keeperDistance(keeper, outfield) {
  if (!keeper || !outfield) return 999;
  const k = kitAppearance(keeper);
  return Math.min(deltaE(k, kitAppearance(outfield)), deltaE(k, outfield.primary), deltaE(keeper.primary, outfield.primary));
}

/**
 * Keeper kit too close to the home or away shirt? Used to block "Next" in
 * the kit designer. → { clash, with: "home" | "away" | null, distance }
 */
export function keeperClash(kits) {
  if (!kits?.keeper) return { clash: false, with: null, distance: 999 };
  const dh = keeperDistance(kits.keeper, kits.home);
  const da = keeperDistance(kits.keeper, kits.away);
  const with_ = dh <= da ? "home" : "away";
  const distance = Math.min(dh, da);
  return { clash: distance < KEEPER_MIN_DE, with: distance < KEEPER_MIN_DE ? with_ : null, distance: Math.round(distance) };
}

/** A keeper colour far from every shirt in `avoid` (tries the club's order first). */
export function pickKeeperColor(avoid = [], seed = 0) {
  const looks = avoid.filter(Boolean).map((k) => (typeof k === "string" ? k : kitAppearance(k)));
  const prims = avoid.filter((k) => k && typeof k === "object").map((k) => k.primary);
  const all = [...looks, ...prims];
  const score = (c) => (all.length ? Math.min(...all.map((x) => deltaE(c, x))) : 999);
  const start = Math.abs(seed) % KEEPER_COLORS.length;
  for (let i = 0; i < KEEPER_COLORS.length; i++) {
    const c = KEEPER_COLORS[(start + i) % KEEPER_COLORS.length];
    if (score(c) >= 45) return c;
  }
  return [...KEEPER_COLORS].sort((a, b) => score(b) - score(a))[0];
}

export function keeperKitFor(color, seed = 0) {
  const dark = brightness(color) < 90;
  const secondary = dark ? "#F4F4F4" : shadeHex(color, 0.45);
  return normalizeKit({
    pattern: (seed >> 2) % 4 === 0 ? "thinHoops" : "plain",
    primary: color,
    secondary,
    sleeves: { length: "long", color, cuff: secondary },
    collar: { style: (seed >> 4) % 2 ? "crew" : "polo", color: secondary },
    shorts: { color: (seed >> 3) % 2 ? color : dark ? color : "#111111", trim: secondary },
    socks: { color, trim: secondary, style: "top" },
    number: { color: readableOn(color), outline: null, font: "block" },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Default kits for any club
// ─────────────────────────────────────────────────────────────────────────────
const contrastOf = (c) => (brightness(c) < 140 ? "#F4F4F4" : "#14213D");

/**
 * A full home / away / keeper set from a club's colours. Deterministic in
 * (name, colours). `opts.crest` (a crest spec) lends its pattern & colours.
 */
export function deriveKits({ name = "", primary, secondary, crest = null, generated = false, id = null } = {}) {
  const h = hashStr(`${name}|kit`);
  const c1 = normHex(primary) || crestBaseColor(name, null);
  let c2 = normHex(secondary);
  const designed = normalizeCrest(crest);
  let crestPattern = null;
  if (designed) {
    const cc = crestColours(designed);
    c2 = c2 && deltaE(c2, c1) >= 25 ? c2 : cc.secondary;
    crestPattern = designed.bg.pattern;
  } else if (generated) {
    // Clubs shown with a generated crest: the shirt follows the crest
    const g = generatedCrestSpec(name, c1);
    crestPattern = g.bg.pattern;
    if (!c2 || deltaE(c2, c1) < 25 || c2 === "#FFFFFF") c2 = deltaE(g.bg.c2, c1) >= 25 ? g.bg.c2 : c2;
  }
  const trim = c2 && deltaE(c2, c1) >= 25 ? c2 : contrastOf(c1);

  // Home: mostly plain shirts; patterns from the crest or ~1 club in 3
  const SHIRT_PATTERNS = ["stripes", "hoops", "sash", "halves", "thinStripes", "centreStripe", "chevron", "quarters"];
  let pattern = "plain";
  const crestMap = { stripes: "stripes", thinStripes: "thinStripes", halves: "halves", hoops: "hoops", thinHoops: "thinHoops", diagonal: "sash", sash: "sash", quarters: "quarters", chevron: "chevron", centreStripe: "centreStripe" };
  const known = generated || designed ? null : clubPattern(id);
  if (known) pattern = known === "sleeves" ? "plain" : known;
  // A real club whose shirt isn't in the table: plain, rather than a made-up pattern
  else if (!generated && !designed) pattern = "plain";
  else if (crestPattern && crestMap[crestPattern] && (designed || (h >> 13) % 2 === 0)) pattern = crestMap[crestPattern];
  else if (!designed && h % 3 === 0) pattern = pick(SHIRT_PATTERNS, h >> 6);
  const contrastSleeves = known ? known === "sleeves" : pattern === "plain" && (generated || !!designed) && (h >> 9) % 7 === 0;
  const shortsPick = (h >> 11) % 5; // 0,1 trim · 2,3 primary · 4 dark
  const shorts = shortsPick < 2 ? trim : shortsPick < 4 ? c1 : brightness(c1) < 60 ? trim : "#111111";
  const home = normalizeKit({
    pattern,
    primary: c1,
    secondary: trim,
    sleeves: { length: "short", color: contrastSleeves ? trim : c1, cuff: (h >> 15) % 3 ? trim : null },
    collar: { style: pick(["crew", "vneck", "polo", "grandad", "crew"], h >> 17), color: trim },
    shorts: { color: shorts, trim: shorts === trim ? c1 : trim },
    socks: { color: (h >> 19) % 3 === 0 ? shorts : c1, trim: shorts === c1 ? trim : c1 === trim ? shorts : trim, style: pick(["top", "plain", "hoops", "top"], h >> 21) },
    number: { color: readableOn(c1), outline: null, font: pick(["block", "classic", "modern"], h >> 23) },
  });

  // Away: the club's second colour, or a light / dark change kit
  let awayPrimary = c2 && deltaE(c2, c1) >= 35 ? c2 : brightness(c1) < 140 ? pick(["#F4F4F4", "#F4F4F4", "#FCBF49", "#9AD3F5"], h >> 7) : pick(["#14213D", "#111111", "#14213D", "#4A4E69"], h >> 7);
  // A patterned home shirt reads as a mix: keep the away shirt clear of that too
  if (deltaE(awayPrimary, kitAppearance(home)) < CLASH_DE + 5) awayPrimary = contrastOf(kitAppearance(home));
  const awaySecondary = deltaE(c1, awayPrimary) >= 30 ? c1 : contrastOf(awayPrimary);
  const awayPattern = (h >> 25) % 5 === 0 ? pick(["thinHoops", "sash", "centreStripe", "band"], h >> 27) : "plain";
  const awayShorts = (h >> 26) % 2 ? awayPrimary : awaySecondary;
  let away = normalizeKit({
    pattern: awayPattern,
    primary: awayPrimary,
    secondary: awaySecondary,
    sleeves: { length: "short", color: awayPrimary, cuff: awaySecondary },
    collar: { style: pick(["crew", "vneck", "polo"], h >> 24), color: awaySecondary },
    shorts: { color: awayShorts, trim: awayShorts === awayPrimary ? awaySecondary : awayPrimary },
    socks: { color: awayShorts, trim: awayShorts === awayPrimary ? awaySecondary : awayPrimary, style: "top" },
    number: { color: readableOn(awayPrimary), outline: null, font: home.number.font },
  });

  if (kitDistance(home, away) < CLASH_DE + 5) {
    // Still reads like the home kit (patterns mix colours): plain, contrasting change kit
    const c = contrastOf(kitAppearance(home));
    away = normalizeKit({ ...away, pattern: "plain", primary: c, secondary: deltaE(c1, c) >= 30 ? c1 : contrastOf(c), sleeves: { ...away.sleeves, color: c }, number: { ...away.number, color: readableOn(c) } });
  }
  const keeper = keeperKitFor(pickKeeperColor([home, away], h >> 3), h);
  return { home, away, keeper };
}

const kitCache = new WeakMap();
/**
 * The kits a club wears: its designed set (team.kits) when it has one, else
 * a deterministic set from its colours / crest. Always complete & valid.
 */
export function teamKits(team) {
  if (!team || typeof team !== "object") return deriveKits({ name: "club" });
  const hit = kitCache.get(team);
  if (hit) return hit;
  const name = team.name || team.displayName || team.team_name || "";
  const generated = !team.teamLogoUrl && !team.team_logo_url;
  const derived = deriveKits({
    name,
    primary: team.teamColor ?? team.team_color,
    secondary: team.teamAwayColor ?? team.team_away_color,
    crest: team.crest || null,
    generated,
    id: team.id ?? team.team_id,
  });
  const out = team.kits ? normalizeKits(team.kits, derived) : derived;
  kitCache.set(team, out);
  return out;
}

/** Kits built to match a freshly designed badge (custom team default). */
export function kitsFromCrest(crest, name = "") {
  const { primary, secondary } = crestColours(crest);
  return deriveKits({ name, primary, secondary, crest });
}

// ─────────────────────────────────────────────────────────────────────────────
// Match kits: who wears what
// ─────────────────────────────────────────────────────────────────────────────
function emergencyKit(base, against) {
  const light = "#F4F4F4";
  const dark = "#111111";
  const c = kitDistance({ ...base, pattern: "plain", primary: light }, against) >= kitDistance({ ...base, pattern: "plain", primary: dark }, against) ? light : dark;
  return normalizeKit({ ...base, pattern: "plain", primary: c, secondary: readableOn(c) === "#FFFFFF" ? "#F4F4F4" : "#111111", sleeves: { length: "short", color: c, cuff: null }, number: { color: readableOn(c), outline: null, font: base?.number?.font } });
}

/**
 * Kits for a match. Home side wears home; the away side wears its home kit
 * unless it clashes, then its away kit (or whichever differs more, or a
 * plain white/black change kit as a last resort). Keepers wear keeper kits,
 * recoloured if one would be confused with any outfield shirt.
 * → { home: { outfield, keeper, which }, away: { outfield, keeper, which } }
 */
export function resolveMatchKits(homeTeam, awayTeam) {
  const H = teamKits(homeTeam);
  const A = teamKits(awayTeam);
  const homeOut = H.home;
  let awayOut = A.home;
  let which = "home";
  if (kitsClash(homeOut, A.home)) {
    if (!kitsClash(homeOut, A.away)) {
      awayOut = A.away;
      which = "away";
    } else {
      const dh = kitDistance(homeOut, A.home);
      const da = kitDistance(homeOut, A.away);
      awayOut = emergencyKit(da >= dh ? A.away : A.home, homeOut);
      which = "alt";
    }
  }
  const seedH = hashStr(homeTeam?.name || "h");
  const seedA = hashStr(awayTeam?.name || "a");
  let homeGK = H.keeper;
  if (keeperDistance(homeGK, homeOut) < KEEPER_MIN_DE || keeperDistance(homeGK, awayOut) < KEEPER_MIN_DE) {
    homeGK = keeperKitFor(pickKeeperColor([homeOut, awayOut], seedH), seedH);
  }
  let awayGK = A.keeper;
  if (keeperDistance(awayGK, homeOut) < KEEPER_MIN_DE || keeperDistance(awayGK, awayOut) < KEEPER_MIN_DE || keeperDistance(awayGK, homeGK) < KEEPER_MIN_DE) {
    awayGK = keeperKitFor(pickKeeperColor([homeOut, awayOut, homeGK], seedA + 5), seedA);
  }
  return { home: { outfield: homeOut, keeper: homeGK, which: "home" }, away: { outfield: awayOut, keeper: awayGK, which } };
}

// ─────────────────────────────────────────────────────────────────────────────
// Club Look: rebrand (name / colours) costs and the once-a-season rule
// ─────────────────────────────────────────────────────────────────────────────
const userTeam = (s) => s?.teams?.find((t) => t.id === s.playerTeam) || null;

/**
 * What a name or colour change costs: a top-flight base of 2.5M scaled to the
 * league's money, plus 4% of the club's balance (rich clubs pay more).
 * Name AND colours together cost 1.5×.
 */
export function rebrandFee(state) {
  const budget = Math.max(0, userTeam(state)?.budget || 0);
  return Math.max(50_000, niceMoney(2_500_000 * moneyScale(state) + budget * 0.04));
}

const sameColour = (a, b) => deltaE(a, b) < 3;
const sameJSON = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Price a Club Look draft against the current club.
 * draft = { name?, shortName?, crest?, kits?, useOriginalLogo? }
 * → { nameChanged, coloursChanged, crestChanged, kitsChanged, fee, blocked, reason, lastSeason }
 */
export function quoteClubLook(state, draft = {}) {
  const t = userTeam(state);
  if (!t) return { blocked: true, reason: "No club", fee: 0 };
  const curKits = teamKits(t);
  const nextKits = draft.kits ? normalizeKits(draft.kits, curKits) : curKits;
  const name = draft.name != null ? String(draft.name).trim().slice(0, 30) : t.name;
  const cur = t.shortName || "";
  // Untouched is unchanged: real clubs have longer short names ("Chelsea") than the four letters typed here
  const short = draft.shortName != null && String(draft.shortName) !== cur ? String(draft.shortName).trim().toUpperCase().slice(0, 4) : cur;
  const nameChanged = !!name && (name !== t.name || short !== (t.shortName || ""));
  const coloursChanged = !sameColour(nextKits.home.primary, curKits.home.primary) || !sameColour(nextKits.away.primary, curKits.away.primary);
  const crestChanged = draft.useOriginalLogo ? !!t.crest : draft.crest !== undefined && !sameJSON(normalizeCrest(draft.crest), normalizeCrest(t.crest));
  const kitsChanged = !!draft.kits && !sameJSON(nextKits, curKits);
  const base = rebrandFee(state);
  const fee = nameChanged && coloursChanged ? niceMoney(base * 1.5) : nameChanged || coloursChanged ? base : 0;
  const lastSeason = t.lastRebrandSeason ?? null;
  let reason = null;
  if (!name) reason = "The club needs a name.";
  else if (fee > 0 && lastSeason === (state.currentSeason || 1)) reason = "The name and colours can only be changed once per season.";
  else if (fee > 0 && (t.budget || 0) < fee) reason = "The club can't afford the rebrand.";
  return { nameChanged, coloursChanged, crestChanged, kitsChanged, fee, blocked: !!reason, reason, lastSeason, name, short, kits: nextKits };
}

/**
 * Apply a Club Look draft to the manager's club (pure). `pay(state, amount,
 * type, description)` moves money and logs it (clubReducer.pay).
 * Badge and kit-style changes are free; name / colours cost quoteClubLook().fee.
 */
export function applyClubLook(state, draft = {}, pay = null) {
  const t = userTeam(state);
  const q = quoteClubLook(state, draft);
  if (!t || q.blocked) return state;
  if (!q.nameChanged && !q.coloursChanged && !q.crestChanged && !q.kitsChanged) return state;
  const season = state.currentSeason || 1;
  const kits = q.kits;
  const next = { ...t, kits, teamColor: kits.home.primary, teamAwayColor: kits.away.primary };
  if (q.nameChanged) {
    next.name = q.name;
    next.displayName = q.name;
    next.shortName = q.short || next.shortName;
    next.formerNames = [...(t.formerNames || []), { name: t.name, until: season }].slice(-10);
  }
  if (draft.useOriginalLogo && t.originalLogoUrl) {
    next.crest = null;
    next.teamLogoUrl = t.originalLogoUrl;
  } else if (q.crestChanged && draft.crest) {
    next.crest = normalizeCrest(draft.crest);
    if (t.teamLogoUrl) {
      // A designed badge replaces the old logo everywhere; keep it to restore later
      next.originalLogoUrl = t.originalLogoUrl || t.teamLogoUrl;
      next.teamLogoUrl = "";
    }
  }
  if (q.fee > 0) next.lastRebrandSeason = season;
  const id = t.id;
  next.players = (t.players || []).map((p) => (q.nameChanged ? { ...p, teamName: q.name } : p));
  let s = {
    ...state,
    teams: state.teams.map((x) => (x.id === id ? next : x)),
    league: q.nameChanged ? (state.league || []).map((r) => (r.teamId === id ? { ...r, name: q.name } : r)) : state.league,
  };
  if (s.world?.teams?.[id]) {
    const w = s.world.teams[id];
    s = { ...s, world: { ...s.world, teams: { ...s.world.teams, [id]: { ...w, name: next.name, short: next.shortName || w.short, color: next.teamColor, away: next.teamAwayColor, logo: next.teamLogoUrl || "" } } } };
  }
  if (q.fee > 0 && pay) {
    const what = q.nameChanged && q.coloursChanged ? "name & colours" : q.nameChanged ? "name" : "colours";
    s = pay(s, -q.fee, "rebrand", `Club rebrand (${what})`);
  }
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// New kits every season (Club Look setting: state.kitAutoNew)
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Which of the club's kits are redesigned at each season's start:
 * state.kitAutoNew = { home, away, keeper }. Saves from before the setting
 * have none (they keep their kits); a new career starts with all three on.
 */
export const KIT_AUTO_OFF = { home: false, away: false, keeper: false };
export const KIT_AUTO_NEW_CAREER = { home: true, away: true, keeper: true };
export const kitAutoNew = (state) => ({ ...KIT_AUTO_OFF, ...(state?.kitAutoNew || {}) });
export const kitAutoAny = (state) => KIT_SLOTS.some((k) => kitAutoNew(state)[k]);

/** Set one slot (or all, slot "all") of the setting. */
export function setKitAutoNew(state, { slot, on } = {}) {
  const cur = kitAutoNew(state);
  if (slot === "all") return { ...state, kitAutoNew: { home: !!on, away: !!on, keeper: !!on } };
  if (!KIT_SLOTS.includes(slot)) return state;
  return { ...state, kitAutoNew: { ...cur, [slot]: on == null ? !cur[slot] : !!on } };
}

const NAMED = [
  ["white", "#F4F4F4"], ["black", "#111111"], ["navy", "#14213D"], ["royal blue", "#1D4F9C"], ["sky blue", "#9AD3F5"],
  ["red", "#E63946"], ["claret", "#7A1F3D"], ["maroon", "#5C1A1B"], ["green", "#2E8B57"], ["dark green", "#1B4332"],
  ["lime", "#C6FF00"], ["yellow", "#FFD23F"], ["gold", "#FCBF49"], ["orange", "#FF7F11"], ["purple", "#7B2CBF"],
  ["pink", "#FF4FA3"], ["grey", "#9E9E9E"], ["charcoal", "#4A4E69"], ["teal", "#2EC4B6"], ["turquoise", "#00B4D8"],
];
/** A plain-English name for a kit colour ("navy", "sky blue"). */
export function colourName(hex) {
  const c = normHex(hex, "#808080");
  let best = NAMED[0];
  let d = Infinity;
  for (const n of NAMED) {
    const x = deltaE(c, n[1]);
    if (x < d) {
      d = x;
      best = n;
    }
  }
  return best[0];
}
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const patternLabel = (id) => (PATTERNS.find((x) => x.id === id)?.label || "Plain").toLowerCase();
const collarLabel = (id) => (COLLAR_STYLES.find((x) => x.id === id)?.label || "Crew").toLowerCase();

/** "Navy and white stripes, v-neck collar, long sleeves, white shorts" */
export function describeKit(kit) {
  const k = normalizeKit(kit);
  const p1 = colourName(k.primary);
  const p2 = colourName(k.secondary);
  const look = k.pattern === "plain" || p1 === p2 ? `${cap(p1)}, plain` : `${cap(p1)} and ${p2} ${patternLabel(k.pattern)}`;
  const bits = [look, `${collarLabel(k.collar.style)} collar`];
  if (k.sleeves.length === "long") bits.push("long sleeves");
  bits.push(`${colourName(k.shorts.color)} shorts`);
  return bits.join(", ");
}

const HOME_PATTERNS = ["plain", "plain", "plain", "stripes", "thinStripes", "hoops", "thinHoops", "sash", "centreStripe", "chevron", "halves", "band"];
const AWAY_PATTERNS = ["plain", "plain", "plain", "thinHoops", "sash", "centreStripe", "band", "chevron", "thinStripes", "chief"];
const AWAY_COLOURS = ["#F4F4F4", "#14213D", "#111111", "#FCBF49", "#9AD3F5", "#E63946", "#2EC4B6", "#7B2CBF", "#FF7F11", "#4A4E69", "#7A1F3D", "#2E8B57", "#C9ADA7", "#FF4FA3", "#1D4F9C", "#FFD23F"];
const flat = (c) => ({ pattern: "plain", primary: c, secondary: c });

/** This season's home shirt: the club's colours, a fresh design. */
function seasonHome(old, h) {
  const c1 = old.primary;
  const trim = deltaE(old.secondary, c1) >= 25 ? old.secondary : contrastOf(c1);
  const pattern = pick(HOME_PATTERNS, h);
  const sp = (h >> 5) % 5;
  const shorts = sp < 2 ? trim : sp < 4 ? c1 : brightness(c1) < 60 ? trim : "#111111";
  return normalizeKit({
    pattern,
    primary: c1,
    secondary: trim,
    sleeves: { length: (h >> 8) % 6 === 0 ? "long" : "short", color: pattern === "plain" && (h >> 9) % 4 === 0 ? trim : c1, cuff: (h >> 11) % 3 ? trim : null },
    collar: { style: pick(["crew", "vneck", "polo", "grandad", "crew", "vneck"], h >> 13), color: trim },
    shorts: { color: shorts, trim: shorts === trim ? c1 : trim },
    socks: { color: (h >> 15) % 3 === 0 ? shorts : c1, trim: shorts === c1 ? trim : c1 === trim ? shorts : trim, style: pick(["top", "plain", "hoops", "top"], h >> 17) },
    number: { color: readableOn(c1), outline: (h >> 19) % 5 === 0 ? trim : null, font: pick(["block", "classic", "modern"], h >> 21) },
  });
}

/** This season's change kit: a new colour clear of the home shirt (and the keeper's, when that stays). */
function seasonAway(old, home, keeper, h) {
  const start = Math.abs(h) % AWAY_COLOURS.length;
  let c = null;
  for (let pass = 0; pass < 2 && !c; pass++) {
    for (let i = 0; i < AWAY_COLOURS.length; i++) {
      const x = AWAY_COLOURS[(start + i) % AWAY_COLOURS.length];
      if (kitDistance(home, flat(x)) < CLASH_DE + 10) continue;
      if (keeper && keeperDistance(keeper, flat(x)) < KEEPER_MIN_DE) continue;
      if (pass === 0 && old && deltaE(x, old.primary) < 12) continue; // a change from last season's if we can
      c = x;
      break;
    }
  }
  c = c || contrastOf(kitAppearance(home));
  const sec = deltaE(home.primary, c) >= 30 ? home.primary : contrastOf(c);
  const shorts = (h >> 7) % 2 ? c : sec;
  let away = normalizeKit({
    pattern: pick(AWAY_PATTERNS, h >> 4),
    primary: c,
    secondary: sec,
    sleeves: { length: "short", color: c, cuff: (h >> 9) % 2 ? sec : null },
    collar: { style: pick(["crew", "vneck", "polo"], h >> 10), color: sec },
    shorts: { color: shorts, trim: shorts === c ? sec : c },
    socks: { color: shorts, trim: shorts === c ? sec : c, style: pick(["top", "plain", "hoops"], h >> 12) },
    number: { color: readableOn(c), outline: null, font: home.number.font },
  });
  if (kitDistance(home, away) < CLASH_DE + 5 || (keeper && keeperDistance(keeper, away) < KEEPER_MIN_DE)) away = normalizeKit({ ...away, pattern: "plain" });
  return away;
}

/**
 * The club's kits for `season` with the chosen slots redesigned (pure,
 * deterministic in club and season). Slots left alone are kept; a new design
 * stays clear of them (home vs away, keeper vs both).
 */
export function seasonKits(team, season, slots = KIT_AUTO_NEW_CAREER) {
  const cur = teamKits(team);
  const base = hashStr(`${team?.name || team?.id || "club"}|kits|${season}`);
  let home = cur.home;
  let away = cur.away;
  for (let tries = 0; tries < 8; tries++) {
    const h = hashStr(`${base}|${tries}`);
    home = slots.home ? seasonHome(cur.home, h) : cur.home;
    away = slots.away ? seasonAway(cur.away, home, slots.keeper ? null : cur.keeper, h >> 3) : cur.away;
    if (kitDistance(home, away) >= CLASH_DE && (slots.keeper || keeperClash({ home, away, keeper: cur.keeper }).distance >= Math.min(KEEPER_MIN_DE, keeperClash(cur).distance))) break;
    if (tries === 7) {
      // Last resort: plain shirts read as their colour
      if (slots.home) home = normalizeKit({ ...home, pattern: "plain" });
      if (slots.away && kitDistance(home, away) < CLASH_DE) away = normalizeKit({ ...away, pattern: "plain", primary: contrastOf(kitAppearance(home)) });
    }
  }
  let keeper = cur.keeper;
  if (slots.keeper) {
    const h = hashStr(`${base}|gk`);
    const at = Math.abs(h) % KEEPER_COLORS.length;
    const order = [...KEEPER_COLORS.slice(at), ...KEEPER_COLORS.slice(0, at)];
    const clear = (c) => keeperDistance(flat(c), home) >= 45 && keeperDistance(flat(c), away) >= 45;
    // A new keeper colour (not last season's when another is clear of both shirts)
    const c = order.find((x) => clear(x) && deltaE(x, cur.keeper.primary) >= 12) || pickKeeperColor([home, away], h);
    keeper = keeperKitFor(c, h);
    if (keeperClash({ home, away, keeper }).clash) keeper = keeperKitFor(pickKeeperColor([home, away], h), h);
  }
  return normalizeKits({ home, away, keeper });
}

/**
 * Season start (clubReducer.seasonTick): the manager's club gets this
 * season's kits for the slots the setting has on. → { state, changes } or
 * null when nothing is redesigned. changes: [{ slot, before, after, was, now }].
 */
export function renewSeasonKits(state) {
  const auto = kitAutoNew(state);
  const slots = KIT_SLOTS.filter((k) => auto[k]);
  const t = userTeam(state);
  if (!slots.length || !t) return null;
  const season = state.currentSeason || 1;
  if (t.kitsSeason === season) return null; // once a season
  const before = teamKits(t);
  const after = seasonKits(t, season, auto);
  const changes = slots
    .filter((k) => !sameJSON(before[k], after[k]))
    .map((k) => ({ slot: k, before: before[k], after: after[k], was: describeKit(before[k]), now: describeKit(after[k]) }));
  if (!changes.length) return null;
  const id = t.id;
  const next = { ...t, kits: after, kitsSeason: season, teamColor: after.home.primary, teamAwayColor: after.away.primary };
  let s = { ...state, teams: state.teams.map((x) => (x.id === id ? next : x)) };
  if (s.world?.teams?.[id]) {
    const w = s.world.teams[id];
    s = { ...s, world: { ...s.world, teams: { ...s.world.teams, [id]: { ...w, color: next.teamColor, away: next.teamAwayColor } } } };
  }
  return { state: s, changes };
}

/** The mail for a season's new kits: { subject, body, data } (MailDetail draws old → new). */
export function newKitsMail(team, season, changes) {
  const label = { home: "Home", away: "Away", keeper: "Keeper" };
  const names = changes.map((c) => label[c.slot].toLowerCase());
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return {
    subject: `New ${list} kit${changes.length > 1 ? "s" : ""} for the new season`,
    body:
      `${team?.name || "The club"} will wear new kits this season.\n\n` +
      changes.map((c) => `${label[c.slot]}: ${c.now}.\n(Last season: ${c.was}.)`).join("\n\n") +
      "\n\nYou can change them, or stop new kits every season, in Club Look.",
    data: { kind: "newKits", season, changes: changes.map((c) => ({ slot: c.slot, before: c.before, after: c.after, was: c.was, now: c.now })) },
  };
}
