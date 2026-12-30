/**
 * utCore.js — offline Ultimate Team: cards, packs, chemistry, squad rating,
 * Division Rivals ladder, SBCs, market, upgrades and daily objectives.
 *
 * Rules follow EA FC's single-player loop (chemistry thresholds club 2/4/7,
 * league 3/5/8, nation 2/5/8 → max 3 per player, 33 per squad) with a
 * Real Football Manager Tycoon-style card levelling/merge layer.
 */
import { getFormationSlots, isNaturalIn, ROLE_GROUP } from "../utils/formations";
import { fakePlayerName, fakeTeamName } from "../utils/fictional";

export const UT_FORMATIONS = ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "4-5-1", "3-4-3", "5-3-2"];
export const MAX_LEVEL = 5;

// ── RNG ──────────────────────────────────────────────────────────────────────
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

let uidCounter = 0;
export const newUid = () => `c${Date.now().toString(36)}${(uidCounter++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

// ── Cards ────────────────────────────────────────────────────────────────────
export function tierOf(ovr) {
  return ovr >= 75 ? "gold" : ovr >= 65 ? "silver" : "bronze";
}

export const RARITY_STYLE = {
  bronze: { colors: ["#D9A066", "#8C5A2B"], text: "#2A1708", label: "Bronze" },
  bronze_rare: { colors: ["#E8A85F", "#6E3E14"], text: "#1E0F04", label: "Rare Bronze" },
  silver: { colors: ["#E3E8EE", "#98A2AE"], text: "#1C232B", label: "Silver" },
  silver_rare: { colors: ["#F5F8FB", "#7F8B99"], text: "#141A21", label: "Rare Silver" },
  gold: { colors: ["#F4DC8C", "#B9933A"], text: "#2B2108", label: "Gold" },
  gold_rare: { colors: ["#FFE27A", "#A97A12"], text: "#241A02", label: "Rare Gold" },
  inform: { colors: ["#2A2A2A", "#0B0B0B"], text: "#F4D27A", label: "In-Form" },
  tots: { colors: ["#2F7BFF", "#0B2A6E"], text: "#E9F6FF", label: "Team of the Season" },
  hero: { colors: ["#B45CFF", "#3A136E"], text: "#FFF0FF", label: "Hero" },
};

export const styleKey = (c) => {
  if (!c) return "gold";
  if (c.special) return c.special;
  const tier = c.tier || tierOf(c.ovr || 0);
  return `${tier}${c.rare ? "_rare" : ""}`;
};

// ── Text fitting (no measuring API on web/native before layout) ─────────────
/**
 * Rough advance width of `text` in ems for a heavy (800–900) uppercase sans
 * face, plus `spacingEm` letter spacing after every glyph (iOS and web both
 * add it after the last one too). Errs wide so the estimate never wraps.
 */
export function textWidthEm(text, spacingEm = 0) {
  let w = 0;
  for (const ch of String(text || "")) {
    if (ch === " ") w += 0.3;
    else if (/[MW]/.test(ch)) w += 0.98;
    else if (/[IÍÌ1.,'|!:]/.test(ch)) w += 0.36;
    else if (/[J]/.test(ch)) w += 0.6;
    else if (/[0-9]/.test(ch)) w += 0.68;
    else if (/[a-z]/.test(ch)) w += 0.64;
    else w += 0.78;
    w += spacingEm;
  }
  return w;
}

/** Largest font size (≤ max, ≥ min) at which `text` fits on one line in `width` px. */
export function fitFontSize(text, width, { max = 40, min = 6, spacingEm = 0 } = {}) {
  const em = textWidthEm(text, spacingEm);
  if (!em || !(width > 0)) return max;
  return Math.max(min, Math.min(max, Math.floor((width / em) * 10) / 10));
}

/**
 * "ULTIMATE TEAM" on a card back of `width` px: stacked on two lines so no
 * word is ever broken, sized to the inner frame (86% of the card inside its
 * border, minus the frame border). Backs too small for that to be legible show "UT" instead.
 */
export function cardBackLabel(width) {
  // 2px outer border, frame inset 7% each side, 1.5px frame border
  const inner = Math.max(0, (width - 4) * 0.86 - 3);
  const spacingEm = 0.12;
  const size = Math.min(width * 0.075, fitFontSize("ULTIMATE", inner * 0.92, { max: 40, min: 0, spacingEm }));
  if (size >= 6) return { lines: ["ULTIMATE", "TEAM"], fontSize: size, letterSpacing: +(size * spacingEm).toFixed(2) };
  const small = Math.min(width * 0.2, fitFontSize("UT", inner * 0.9, { max: 40, min: 0, spacingEm }));
  return { lines: ["UT"], fontSize: small, letterSpacing: +(small * spacingEm).toFixed(2) };
}

/** Build a card from a database player row. */
export function makeCard(row, opts = {}) {
  if (!row) return null;
  const boost = opts.boost || 0;
  const ovr = Math.min(99, (row.overall || 50) + boost);
  const sb = (v) => Math.min(99, (v || 40) + boost);
  return {
    uid: newUid(),
    pid: String(row.player_id),
    // Unlicensed by default: look-alike player/club names, generated faces.
    // The real names are kept so a licensed career can show them (see UTContext).
    name: fakePlayerName(row.short_name || row.long_name || "", row.nationality),
    realName: row.short_name || row.long_name || "",
    ovr,
    baseOvr: row.overall,
    pos: row.position || "MID",
    roles: row.original_positions || "",
    nat: row.nationality || "",
    club: fakeTeamName(row.team_name || "") || "",
    realClub: row.team_name || "",
    clubId: String(row.team_id || ""),
    league: row.league_name || "",
    leagueId: String(row.league_id || ""),
    face: "",
    age: row.age,
    pac: sb(row.pace),
    sho: sb(row.shooting),
    pas: sb(row.passing),
    dri: sb(row.dribbling),
    def: sb(row.defending),
    phy: sb(row.physic),
    // Keepers show their goalkeeping face stats on the card (DIV/HAN/KIC/REF/SPD/POS)
    gk:
      row.position === "GK" && row.goalkeeping_diving
        ? [
            ["DIV", sb(row.goalkeeping_diving)],
            ["HAN", sb(row.goalkeeping_handling)],
            ["KIC", sb(row.goalkeeping_kicking)],
            ["REF", sb(row.goalkeeping_reflexes)],
            ["SPD", sb(row.movement_sprint_speed)],
            ["POS", sb(row.goalkeeping_positioning)],
          ]
        : null,
    height: row.height_cm || 180,
    skill: row.skill_moves || 2,
    tier: tierOf(ovr),
    rare: !!opts.rare,
    special: opts.special || "",
    level: 0,
    untradeable: !!opts.untradeable,
  };
}

/** Older saves stored real names on cards: give them look-alikes (idempotent). */
export function fictionalizeCard(c) {
  if (!c || c.realName !== undefined) return c;
  return { ...c, realName: c.name || "", realClub: c.club || "", name: fakePlayerName(c.name || "", c.nat), club: fakeTeamName(c.club || "") || "", face: "" };
}

/** Unlicensed view: the made-up club name the careers use, which follows the club's colours. */
export function lookAlikeCard(c, color) {
  if (!c?.realClub || !color) return c;
  const club = fakeTeamName(c.realClub, color) || c.club;
  return club === c.club ? c : { ...c, club };
}

/** Licensed view of a card: the real names stored alongside the look-alikes. */
export function realNameCard(c) {
  if (!c || c.realName === undefined) return c;
  return { ...c, name: c.realName || c.name, club: c.realClub || c.club };
}

/** Apply a card transform to every stored card (collection, market, transfer list, best pull). */
export function mapUTCards(state, fn) {
  if (!state?.cards) return state;
  const cards = {};
  for (const [k, c] of Object.entries(state.cards)) cards[k] = fn(c);
  const market = state.market?.listings ? { ...state.market, listings: state.market.listings.map((l) => (l?.card ? { ...l, card: fn(l.card) } : l)) } : state.market;
  const next = { ...state, cards, market };
  if (Array.isArray(state.transferList)) next.transferList = state.transferList.map((l) => (l?.card ? { ...l, card: fn(l.card) } : l));
  if (state.draft?.run?.picks) {
    const each = (o) => Object.fromEntries(Object.entries(o).map(([k, c]) => [k, fn(c)])), run = state.draft.run;
    next.draft = { ...state.draft, run: { ...run, picks: each(run.picks), ...(run.bench ? { bench: each(run.bench) } : {}) } };
  }
  if (Array.isArray(state.unassigned)) next.unassigned = state.unassigned.map((c) => (c ? fn(c) : c));
  if (state.stats?.best?.card) {
    const card = fn(state.stats.best.card);
    next.stats = { ...state.stats, best: { ...state.stats.best, card, name: card?.name || state.stats.best.name } };
  }
  return next;
}

/** Effective rating including training levels. */
export const cardRating = (c) => Math.min(99, (c?.ovr || 0) + (c?.level || 0));

export function quickSellValue(c) {
  if (!c) return 0;
  const o = cardRating(c);
  let v;
  if (o < 65) v = 30 + (o - 50) * 3;
  else if (o < 75) v = 150 + (o - 65) * 12;
  else v = 450 + (o - 75) * 70;
  if (c.rare) v *= 1.5;
  if (c.special) v *= 3;
  return Math.max(20, Math.round(v / 10) * 10);
}

// ── Club capacity ────────────────────────────────────────────────────────────
/**
 * Hard cap on the club. Every card in state.cards counts — starting XI, bench
 * and reserves alike (they are all part of the club). Cards on the transfer
 * list have left the club while listed, so they don't count; pack/market
 * overflow waits in state.unassigned (outside the club, not playable) until
 * space is made. Saves already over the cap still load untouched: they just
 * can't take new cards until they are back under it.
 */
export const CLUB_LIMIT = 75;
export const clubCount = (state) => Object.keys(state?.cards || {}).length;
export const clubRoom = (state) => Math.max(0, CLUB_LIMIT - clubCount(state));
export const unassignedCards = (state) => (Array.isArray(state?.unassigned) ? state.unassigned.filter(Boolean) : []);
/** Can `n` new cards (a market buy, a pack) enter the club right now? Waiting overflow must be dealt with first. */
export const canAddCards = (state, n = 1) => unassignedCards(state).length === 0 && clubRoom(state) >= n;
/** Why new cards can't be added right now, or null when there's room. */
export function capacityBlock(state) {
  const pile = unassignedCards(state).length;
  if (pile) return `${pile} unassigned card${pile > 1 ? "s are" : " is"} still waiting for a place in your club. Quick sell, list or combine players in the Club tab, then move ${pile > 1 ? "them" : "it"} in.`;
  if (clubRoom(state) <= 0) return `Your club is full (${clubCount(state)}/${CLUB_LIMIT}). Quick sell, list on the market or combine players in the Club tab to make space.`;
  return null;
}

/**
 * Place incoming cards: they fill the free space (best first) and the rest
 * wait in the unassigned pile. Cards already waiting keep their priority, so
 * nothing new enters the club while the pile isn't empty. Never drops a card.
 */
export function placeCards(state, incoming) {
  const cards = { ...(state?.cards || {}) };
  const pile = unassignedCards(state);
  const waiting = new Set(pile.map((c) => c.uid));
  let room = pile.length ? 0 : clubRoom(state);
  const fresh = [];
  for (const c of (incoming || []).filter(Boolean)) {
    if (cards[c.uid]) cards[c.uid] = c; // already in the club: refresh in place
    else if (!waiting.has(c.uid)) fresh.push(c);
  }
  fresh.sort((a, b) => cardRating(b) - cardRating(a));
  const extra = [];
  for (const c of fresh) {
    if (room > 0) {
      cards[c.uid] = c;
      room--;
    } else extra.push(c);
  }
  return { cards, unassigned: [...pile, ...extra] };
}

/** Move waiting cards into the club while there is room (the chosen uids, else best first). */
export function fillFromPile(state, uids = null) {
  const pile = unassignedCards(state);
  if (!pile.length) return state;
  const want = uids ? pile.filter((c) => uids.includes(c.uid)) : [...pile].sort((a, b) => cardRating(b) - cardRating(a));
  let room = clubRoom(state);
  const cards = { ...state.cards };
  const moved = new Set();
  for (const c of want) {
    if (room <= 0) break;
    cards[c.uid] = c;
    moved.add(c.uid);
    room--;
  }
  return { ...state, cards, unassigned: pile.filter((c) => !moved.has(c.uid)) };
}

// ── Combine (3 → 1 trade-up) ─────────────────────────────────────────────────
/**
 * Duplicates can already be merged into a level (MERGE) and SBCs swap 11
 * cards for a pack; Combine is the quick way to thin the club: any 3 cards
 * outside the XI/bench become 1 random player rated around their average
 * (avg ±1, widening only if the pool has nobody that close). The new card is
 * rare if most inputs were, and untradeable if any input was (starter cards
 * can't be laundered into sellable ones). Frees 2 club slots.
 */
export const COMBINE_COUNT = 3;
export const combineTarget = (cards) => {
  const list = (cards || []).filter(Boolean);
  return list.length ? Math.round(list.reduce((s, c) => s + cardRating(c), 0) / list.length) : 0;
};
/** null when these uids can be combined, else the reason they can't. */
export function combineProblem(state, uids) {
  const ids = [...new Set(uids || [])];
  if (ids.length !== COMBINE_COUNT) return `Pick exactly ${COMBINE_COUNT} players.`;
  const squad = new Set([...(state?.squad?.xi || []), ...(state?.squad?.bench || [])].filter(Boolean));
  if (ids.some((u) => !state?.cards?.[u])) return "Only cards in your club can be combined.";
  if (ids.some((u) => squad.has(u))) return "Players in your starting XI or bench can't be combined.";
  if (ids.some((u) => state.cards[u]?.myPlayer || u === state?.myPlayer?.uid)) return "My Player can't be combined.";
  return null;
}
/** Can this club card go into a combine? (in the club, not in the XI/bench, not My Player) */
export function combineEligible(state, uid) {
  const c = state?.cards?.[uid];
  if (!c || c.myPlayer || uid === state?.myPlayer?.uid) return false;
  const squad = [...(state?.squad?.xi || []), ...(state?.squad?.bench || [])];
  return !squad.includes(uid);
}
/**
 * Auto-select for Combine: keeps the eligible picks already made and fills
 * the rest with the lowest-rated eligible cards (ties: plain before rare
 * before special, then fewer training levels, then uid so it's stable).
 * When the picks are already full it starts over with the 3 lowest.
 * `among` (optional uids, e.g. the cards the current filter shows) is tried
 * first; the rest of the club fills any gap. Returns up to COMBINE_COUNT uids.
 */
export function autoCombinePick(state, picked = [], among = null) {
  const keepIn = (picked || []).filter((u, i, a) => a.indexOf(u) === i && combineEligible(state, u));
  const keep = keepIn.length >= COMBINE_COUNT ? [] : keepIn;
  const rank = (c) => (c.special ? 2 : c.rare ? 1 : 0);
  const order = (list) =>
    list
      .filter((c) => c && !keep.includes(c.uid) && combineEligible(state, c.uid))
      .sort((a, b) => cardRating(a) - cardRating(b) || rank(a) - rank(b) || (a.level || 0) - (b.level || 0) || String(a.uid).localeCompare(String(b.uid)));
  const all = Object.values(state?.cards || {});
  const first = among ? order(among.map((u) => state?.cards?.[u])) : [];
  const out = [...keep];
  for (const c of [...first, ...order(all)]) {
    if (out.length >= COMBINE_COUNT) break;
    if (!out.includes(c.uid)) out.push(c.uid);
  }
  return out;
}
export function combineResult(pool, cards, seed = Date.now()) {
  const list = (cards || []).filter(Boolean);
  const rows = pool?.rows || [];
  if (!list.length || !rows.length) return null;
  const r = rng(seed);
  const target = combineTarget(list);
  const used = new Set(list.map((c) => String(c.pid)));
  let cand = [];
  for (let w = 1; w <= 12 && !cand.length; w++) cand = rows.filter((x) => Math.abs((x.overall || 0) - target) <= w && !used.has(String(x.player_id)));
  if (!cand.length) cand = rows;
  const row = cand[Math.floor(r() * cand.length)];
  const rares = list.filter((c) => c.rare || c.special).length;
  return makeCard(row, { rare: rares * 2 > list.length, untradeable: list.some((c) => c.untradeable) });
}

/**
 * What a rating is worth on the market is what the player came with. Training
 * and evolutions make him better, but a buyer only gives back this share of
 * what was spent on them: raising a player to sell him never pays.
 */
export const GROWTH_SHARE = 0.5;
const levelCost = (c, level) => {
  const mult = c.special ? 3 : c.tier === "gold" ? 2 : c.tier === "silver" ? 1.2 : 0.7;
  return Math.round((400 * (level + 1) * mult) / 50) * 50;
};
/** Bux put into a card: its training levels, and its evolutions (utModes.evolveCard keeps those on the card). */
export function growthSpent(c) {
  let sum = c?.evoSpent || 0;
  for (let l = 0; l < (c?.level || 0); l++) sum += levelCost(c, l);
  return sum;
}

/** Price on the (offline) transfer market. */
export function marketPrice(c) {
  if (!c) return 0;
  const full = priceAt(c, cardRating(c));
  if (!c.level && !c.evoOvr) return full;
  return Math.min(full, Math.round((priceAt(c, (c.ovr || 0) - (c.evoOvr || 0)) + growthSpent(c) * GROWTH_SHARE) / 50) * 50);
}
function priceAt(c, o) {
  let p = 200 * Math.pow(1.24, o - 60);
  if (c.rare) p *= 1.25;
  if (c.special) p *= 2.2;
  if (o < 60) p = 150 + o;
  return Math.max(150, Math.round(p / 50) * 50);
}

export const upgradeCost = (c) => levelCost(c, c.level || 0);

// ── Pool ─────────────────────────────────────────────────────────────────────
export function indexPool(rows) {
  const byTier = { bronze: [], silver: [], gold: [] };
  const hi = [];
  for (const r of rows) {
    byTier[tierOf(r.overall)].push(r);
    if (r.overall >= 82) hi.push(r);
  }
  return { rows, byTier, hi };
}

// ── Packs ────────────────────────────────────────────────────────────────────
// Bought with coins; every pack holds six players.
// `ink`: text colour on the light banners (white otherwise)
export const PACKS = [
  { id: "bronze", name: "Bronze Pack", ink: "#1E0F04", price: 375, items: 6, tiers: { bronze: 1 }, rare: 1, color: ["#D9A066", "#6E3E14"], desc: "6 bronze players, 1 rare" },
  { id: "silver", name: "Silver Pack", ink: "#141A21", price: 1250, items: 6, tiers: { silver: 1 }, rare: 1, color: ["#E3E8EE", "#7F8B99"], desc: "6 silver players, 1 rare" },
  { id: "gold", name: "Gold Pack", ink: "#241A02", price: 3750, items: 6, tiers: { gold: 0.85, silver: 0.15 }, rare: 1, color: ["#F4DC8C", "#A97A12"], desc: "6 players, mostly gold" },
  { id: "premium_gold", name: "Premium Gold", ink: "#241A02", price: 7500, items: 6, tiers: { gold: 1 }, rare: 3, inform: 0.04, color: ["#FFE27A", "#8C6510"], desc: "6 gold players, 3 rare" },
  { id: "rare_players", name: "Rare Players", price: 16000, items: 6, tiers: { gold: 1 }, rare: 6, guarantee: 82, inform: 0.07, color: ["#2B2B2B", "#C9A227"], desc: "6 rare golds, one 82+" },
  { id: "mega", name: "Mega Pack", price: 30000, items: 6, tiers: { gold: 1 }, rare: 6, guarantee: 84, guarantees: 2, inform: 0.1, color: ["#6B2BD9", "#1C0B45"], desc: "6 rare golds, two 84+" },
];
export const PACK_BY_ID = Object.fromEntries(PACKS.map((p) => [p.id, p]));
export const FREE_PACK_ID = "gold";

const TIER_FLOOR = { bronze: 50, silver: 65, gold: 75 };
const TIER_CEIL = { bronze: 64, silver: 74, gold: 99 };
const PICK_TRIES = 12;
/** Chance a drawn candidate is kept: higher-rated players are rarer (falls per OVR point above the tier floor). */
const keepChance = (tier, ovr) => Math.pow(0.84, Math.max(0, ovr - (TIER_FLOOR[tier] ?? 50) - 2));
const tierList = (pool, tier) => (pool.byTier?.[tier]?.length ? pool.byTier[tier] : pool.rows || []);

function pickRow(pool, tier, r, minOvr = 0) {
  const list = tierList(pool, tier);
  for (let tries = 0; tries < PICK_TRIES; tries++) {
    const row = list[Math.floor(r() * list.length)];
    if (!row || row.overall < minOvr) continue;
    if (r() < keepChance(tier, row.overall) || tries === PICK_TRIES - 1) return row;
  }
  return list[0];
}

/** Probability of each tier exactly as openPack's rollTier draws it (u ∈ [0,1), first tier catches any leftover). */
function tierChances(def) {
  const tiers = Object.entries(def.tiers);
  let cum = 0;
  const out = tiers.map(([t, w]) => {
    const lo = Math.min(1, cum);
    cum += w;
    return [t, Math.min(1, cum) - lo];
  });
  if (cum < 1 && out.length) out[0][1] += 1 - cum;
  return out;
}

/** @returns card[] (best first) */
export function openPack(pool, packId, seed = Date.now()) {
  const def = PACK_BY_ID[packId];
  const r = rng(seed);
  const cards = [];
  const tiers = Object.entries(def.tiers);
  const rollTier = () => {
    let u = r();
    for (const [t, w] of tiers) {
      if ((u -= w) <= 0) return t;
    }
    return tiers[0][0];
  };
  const guarantees = def.guarantee ? def.guarantees || 1 : 0;
  for (let i = 0; i < def.items; i++) {
    let row;
    if (i < guarantees) {
      const hi = pool.hi.filter((x) => x.overall >= def.guarantee);
      row = hi[Math.floor(r() * hi.length)] || pickRow(pool, "gold", r);
    } else row = pickRow(pool, rollTier(), r);
    if (!row) continue;
    const rare = i < def.rare || r() < 0.2;
    const inform = def.inform && r() < def.inform;
    cards.push(makeCard(row, { rare, special: inform ? "inform" : "", boost: inform ? 2 + Math.floor(r() * 3) : 0 }));
  }
  return cards.sort((a, b) => cardRating(b) - cardRating(a));
}

// ── Walkout ──────────────────────────────────────────────────────────────────
/** 83+ (training levels included) or any special card gets the FC-style walkout. */
export const isWalkoutCard = (best) => !!(best && (cardRating(best) >= 83 || best.special));

/**
 * Order the cards of a pack are dealt in the one-by-one reveal: weakest first,
 * so the best card is always the last one flipped (ties keep pack order).
 */
export function revealOrder(cards) {
  return (cards || [])
    .filter(Boolean)
    .map((c, i) => [c, i])
    .sort((a, b) => cardRating(a[0]) - cardRating(b[0]) || (a[0].special ? 1 : 0) - (b[0].special ? 1 : 0) || b[1] - a[1])
    .map(([c]) => c);
}

/** Every card in a pack that earns its own walkout, in reveal order. */
export const walkoutCards = (cards) => revealOrder(cards).filter(isWalkoutCard);

/**
 * The walkout beats, in order (ms = how long the beat holds before moving on;
 * the last beat waits for a tap): lights/flare → nation flag → position →
 * club crest → the player walks out of the tunnel → the card lands beside him.
 */
export const WALKOUT_STEPS = [
  { key: "intro", ms: 1900 },
  { key: "nation", ms: 1800 },
  { key: "position", ms: 1600 },
  { key: "club", ms: 1800 },
  { key: "walk", ms: 3000 },
  { key: "card", ms: null },
];

// ── Exact pack odds (mirrors openPack/pickRow step by step) ──────────────────
const addTo = (dist, ovr, p) => p > 0 && dist.set(ovr, (dist.get(ovr) || 0) + p);

/** OVR → probability of the row pickRow(pool, tier) returns. */
function pickRowDist(pool, tier) {
  const list = tierList(pool, tier);
  const dist = new Map();
  if (!list.length) return dist;
  const counts = new Map();
  for (const row of list) counts.set(row.overall, (counts.get(row.overall) || 0) + 1);
  // Each try draws a row uniformly and keeps it with keepChance; the last try always keeps
  let accept = 0;
  for (const [ovr, n] of counts) accept += (n / list.length) * keepChance(tier, ovr);
  const miss = 1 - accept;
  const lastTry = Math.pow(miss, PICK_TRIES - 1);
  const kept = accept > 0 ? (1 - lastTry) / accept : PICK_TRIES - 1;
  for (const [ovr, n] of counts) {
    const w = n / list.length;
    addTo(dist, ovr, w * keepChance(tier, ovr) * kept + w * lastTry);
  }
  return dist;
}

/**
 * OVR distribution of ONE card pulled from the pack (each of its slots equally
 * likely), including in-form boosts. Probabilities sum to 1.
 */
export function packCardDistribution(pool, packId) {
  const def = PACK_BY_ID[packId];
  const dist = new Map();
  if (!def || !pool?.rows?.length) return dist;
  const guarantees = def.guarantee ? def.guarantees || 1 : 0;
  const tierDists = {};
  const tierDist = (t) => tierDists[t] || (tierDists[t] = pickRowDist(pool, t));
  const regular = new Map();
  for (const [t, p] of tierChances(def)) for (const [ovr, q] of tierDist(t)) addTo(regular, ovr, p * q);
  let guaranteed = new Map();
  if (guarantees) {
    const hi = (pool.hi || []).filter((x) => x.overall >= def.guarantee);
    if (hi.length) hi.forEach((row) => addTo(guaranteed, row.overall, 1 / hi.length));
    else guaranteed = tierDist("gold");
  }
  const inform = def.inform || 0;
  const slot = (base, share) => {
    for (const [ovr, q] of base) {
      addTo(dist, ovr, share * q * (1 - inform));
      // In-forms get +2..+4 with equal chance
      for (let b = 2; b <= 4; b++) addTo(dist, Math.min(99, ovr + b), (share * q * inform) / 3);
    }
  };
  const g = Math.min(guarantees, def.items);
  if (g) slot(guaranteed, g / def.items);
  if (def.items - g) slot(regular, (def.items - g) / def.items);
  // Normalise away any rounding drift
  const total = [...dist.values()].reduce((a, b) => a + b, 0);
  if (total > 0) for (const [k, v] of dist) dist.set(k, v / total);
  return dist;
}

// Band edges per card tier; a pack shows the bands of the tiers it draws from
const TIER_BANDS = { bronze: [50, 55, 60], silver: [65, 68, 71], gold: [75, 80, 83, 85, 88] };

/** Mutually exclusive OVR bands for a pack (lo/hi inclusive). */
export function packBands(packId) {
  const def = PACK_BY_ID[packId];
  if (!def) return [];
  const tiers = Object.entries(def.tiers).filter(([, w]) => w > 0);
  if (def.guarantee && !tiers.some(([t]) => t === "gold")) tiers.push(["gold", 0]);
  const edges = new Set();
  for (const [t, w] of tiers) {
    // A minority tier (e.g. the 15% silver in a gold pack) is shown as one band
    const minor = tiers.length > 1 && w < 0.5 && !(def.guarantee && t === "gold");
    (minor ? [TIER_FLOOR[t]] : TIER_BANDS[t]).forEach((e) => edges.add(e));
  }
  const sorted = [...edges].sort((a, b) => a - b);
  const top = Math.max(...tiers.map(([t]) => TIER_CEIL[t]));
  return sorted.map((lo, i) => ({ lo, hi: i + 1 < sorted.length ? sorted[i + 1] - 1 : top }));
}

const bandLabel = (b) => (b.hi >= 99 ? `${b.lo}+` : b.lo <= 0 ? `≤${b.hi}` : b.lo === b.hi ? `${b.lo}` : `${b.lo}–${b.hi}`);

/** Round probabilities to percentages with `dp` decimals that sum to exactly 100 (largest remainder). */
export function roundTo100(ps, dp = 1) {
  const scale = 100 * Math.pow(10, dp);
  const raw = ps.map((p) => Math.max(0, p) * scale);
  const total = raw.reduce((a, b) => a + b, 0);
  if (!total) return ps.map(() => 0);
  const norm = raw.map((v) => (v * scale) / total);
  const fl = norm.map(Math.floor);
  let left = scale - fl.reduce((a, b) => a + b, 0);
  const order = norm.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) fl[order[k][1]]++;
  return fl.map((v) => v / Math.pow(10, dp));
}

/**
 * Per-card OVR odds for a pack: each band is the chance that one pulled card
 * lands in it. Bands never overlap, so `p` sums to 1 and `pct` to exactly 100.
 */
export function packBandOdds(pool, packId) {
  const dist = packCardDistribution(pool, packId);
  if (!dist.size) return [];
  const bands = packBands(packId).map((b) => ({ ...b }));
  const ovrs = [...dist.keys()];
  const min = Math.min(...ovrs);
  const max = Math.max(...ovrs);
  // Keep every pulled rating inside a band (fallback pools can reach outside the tier)
  if (min < bands[0].lo) bands.unshift({ lo: 0, hi: bands[0].lo - 1 });
  const last = bands[bands.length - 1];
  if (max > last.hi) bands.push({ lo: last.hi + 1, hi: 99 });
  const ps = bands.map((b) => ovrs.reduce((s, o) => s + (o >= b.lo && o <= b.hi ? dist.get(o) : 0), 0));
  const pcts = roundTo100(ps, 1);
  return bands.map((b, i) => ({ ...b, label: bandLabel(b), p: ps[i], pct: pcts[i] }));
}

export const ODDS_THRESHOLDS = [75, 80, 83, 85, 88];
const oddsCache = new WeakMap();

/**
 * Pack odds (memoised per pool + pack): exact per-card OVR bands plus
 * Monte-Carlo pack-level stats from `sims` deterministic openings.
 */
export function packOdds(pool, packId, sims = 300) {
  if (!pool || !PACK_BY_ID[packId]) return null;
  let byPool = oddsCache.get(pool);
  if (!byPool) oddsCache.set(pool, (byPool = {}));
  const key = `${packId}:${sims}`;
  if (byPool[key]) return byPool[key];
  const hits = Object.fromEntries(ODDS_THRESHOLDS.map((t) => [t, 0]));
  let rares = 0;
  let informs = 0;
  let best = 0;
  let avg = 0;
  for (let i = 0; i < sims; i++) {
    const cards = openPack(pool, packId, (i + 1) * 2654435761);
    const top = cardRating(cards[0]);
    ODDS_THRESHOLDS.forEach((t) => top >= t && hits[t]++);
    rares += cards.filter((c) => c.rare).length;
    if (cards.some((c) => c.special)) informs++;
    best += top;
    avg += cards.length ? cards.reduce((s, c) => s + cardRating(c), 0) / cards.length : 0;
  }
  const res = {
    sims,
    bands: packBandOdds(pool, packId),
    atLeast: ODDS_THRESHOLDS.map((t) => ({ ovr: t, p: hits[t] / sims })),
    rares: rares / sims,
    inform: informs / sims,
    best: best / sims,
    avg: avg / sims,
  };
  byPool[key] = res;
  return res;
}

/** A starter club: enough bronze/silver/gold to field a team. */
export function starterCards(pool, seed = Date.now()) {
  const r = rng(seed);
  const need = { GK: 2, DEF: 6, MID: 6, FWD: 4 };
  const cards = [];
  for (const [pos, n] of Object.entries(need)) {
    for (let i = 0; i < n; i++) {
      const tier = i === 0 ? "gold" : i < 3 ? "silver" : "bronze";
      const list = (pool.byTier[tier] || []).filter((x) => x.position === pos && x.overall <= (tier === "gold" ? 77 : 99));
      const row = list[Math.floor(r() * list.length)] || pickRow(pool, tier, r);
      cards.push(makeCard(row, { untradeable: true }));
    }
  }
  return cards;
}

// ── Positions & chemistry ───────────────────────────────────────────────────
export function inPosition(card, role) {
  if (!card) return false;
  return isNaturalIn({ originalPositions: card.roles, position: card.pos }, role);
}

/** Rating in a slot: natural role full, same group −3, other groups more. */
export function slotRating(card, role) {
  const base = cardRating(card);
  if (inPosition(card, role)) return base;
  const group = ROLE_GROUP[role.replace(/\d+$/, "")] || "MID";
  if (group === card.pos) return base - 3;
  if (group === "GK" || card.pos === "GK") return Math.max(20, base - 45);
  const far = (card.pos === "DEF" && group === "FWD") || (card.pos === "FWD" && group === "DEF");
  return base - (far ? 12 : 6);
}

const steps = (n, t) => (n >= t[2] ? 3 : n >= t[1] ? 2 : n >= t[0] ? 1 : 0);

/**
 * @param squad [{ card, role }] starting XI
 * @returns { total, per: {uid: 0..3} }
 */
export function chemistry(squad) {
  const xi = squad.filter((s) => s.card);
  const count = (key) => {
    const m = {};
    xi.forEach((s) => (m[s.card[key]] = (m[s.card[key]] || 0) + 1));
    return m;
  };
  const clubs = count("clubId");
  const leagues = count("leagueId");
  const nats = count("nat");
  const per = {};
  let total = 0;
  for (const s of xi) {
    const c = s.card;
    let pts;
    if (!inPosition(c, s.role)) pts = 0;
    else if (c.special === "hero" || c.myPlayer) pts = 3; // heroes and your My Player always link
    else pts = Math.min(3, steps(clubs[c.clubId], [2, 4, 7]) + steps(leagues[c.leagueId], [3, 5, 8]) + steps(nats[c.nat], [2, 5, 8]));
    per[c.uid] = pts;
    total += pts;
  }
  return { total, per };
}

/** FUT-style squad rating (rewards strong players above the average). */
export function squadRating(cards) {
  const list = cards.filter(Boolean).map(cardRating);
  if (!list.length) return 0;
  const avg = list.reduce((a, b) => a + b, 0) / 11;
  const excess = list.reduce((a, r) => a + Math.max(0, r - avg), 0) / 11;
  return Math.min(99, Math.round(avg + excess));
}

export function xiFromSquad(state) {
  const slots = getFormationSlots(state.squad.formation);
  return slots.map((slot, i) => ({ slot, role: slot.role, card: state.cards[state.squad.xi[i]] || null }));
}

/** Overall strength the match engine sees, chemistry included. */
export function teamStrength(state) {
  const xi = xiFromSquad(state);
  const chem = chemistry(xi);
  const avg = xi.reduce((s, e) => s + (e.card ? slotRating(e.card, e.role) + (chem.per[e.card.uid] - 1) : 30), 0) / 11;
  return { avg: Math.round(avg), chem: chem.total, rating: squadRating(xi.map((e) => e.card)), per: chem.per };
}

/** Auto-build the best XI from the club for a formation. */
export function autoSquad(cards, formation) {
  const slots = getFormationSlots(formation);
  const pool = Object.values(cards);
  const pairs = [];
  slots.forEach((slot, i) => {
    for (const c of pool) {
      let score = slotRating(c, slot.role);
      if (inPosition(c, slot.role)) score += 2;
      pairs.push({ i, c, score });
    }
  });
  pairs.sort((a, b) => b.score - a.score);
  const xi = Array(11).fill(null);
  const used = new Set();
  for (const { i, c } of pairs) {
    if (xi[i] || used.has(c.uid) || used.has(`p${c.pid}`)) continue;
    xi[i] = c.uid;
    used.add(c.uid);
    used.add(`p${c.pid}`);
  }
  const bench = pool
    .filter((c) => !used.has(c.uid) && !used.has(`p${c.pid}`))
    .sort((a, b) => cardRating(b) - cardRating(a))
    .slice(0, 7)
    .map((c) => c.uid);
  return { formation, xi, bench };
}

/** Unrounded match-engine strength of an XI (slot ratings + chemistry bonus). */
export function effectiveStrength(cards, squad) {
  const xi = getFormationSlots(squad.formation).map((slot, i) => ({ role: slot.role, card: cards[squad.xi[i]] || null }));
  const chem = chemistry(xi);
  return xi.reduce((s, e) => s + (e.card ? slotRating(e.card, e.role) + (chem.per[e.card.uid] - 1) : 30), 0) / 11;
}

/** Auto-build across every formation and keep the strongest. */
export function bestSquad(cards) {
  let best = null;
  for (const f of UT_FORMATIONS) {
    const squad = autoSquad(cards, f);
    const strength = effectiveStrength(cards, squad);
    if (!best || strength > best.strength) best = { squad, strength };
  }
  return best.squad;
}

// ── Division Rivals ─────────────────────────────────────────────────────────
export const DIVISIONS = [
  { id: 10, ovr: 62, reward: 1500, pack: "bronze" },
  { id: 9, ovr: 65, reward: 2000, pack: "silver" },
  { id: 8, ovr: 68, reward: 2500, pack: "silver" },
  { id: 7, ovr: 71, reward: 3500, pack: "gold" },
  { id: 6, ovr: 74, reward: 4500, pack: "gold" },
  { id: 5, ovr: 77, reward: 5500, pack: "premium_gold" },
  { id: 4, ovr: 79, reward: 7000, pack: "premium_gold" },
  { id: 3, ovr: 81, reward: 8500, pack: "rare_players" },
  { id: 2, ovr: 83, reward: 10000, pack: "rare_players" },
  { id: 1, ovr: 85, reward: 11000, pack: "mega" },
  { id: 0, ovr: 87, reward: 15000, pack: "mega" },
];
export const divisionInfo = (id) => DIVISIONS.find((d) => d.id === id) || DIVISIONS[0];
export const divisionLabel = (id) => (id === 0 ? "Elite Division" : `Division ${id}`);
export const TOP_DIVISION = 0;
export const BOTTOM_DIVISION = 10;
export const LEAGUE_SIZE = 12;
export const SEASON_GAMES = LEAGUE_SIZE - 1;
export const PROMO_SPOTS = 3;
export const RELEGATION_SPOTS = 3;
export const USER_TEAM = "me";

export const CLUB_NAMES = [
  "Rivals FC", "Iron Wolves", "Neon City", "Royal Harbour", "Atlético Norte", "Dynamo Volt", "Sporting Lux", "Red Comets",
  "Blue Lagoon", "Olympic Stars", "Real Aurora", "Inter Nova", "Northside United", "Crimson Athletic", "Silver Falcons", "Union Saint-Lys",
  "Thunder Bay", "Racing Solaris", "FC Polaris", "Vanguard Town", "Emerald Rovers", "Golden Lions", "Kingsport Albion", "Meridian FC",
  "Steel City", "Phoenix Rangers", "Coastal Wanderers", "Rheinland 09", "Deportivo Sol", "Misty Isle", "Lokomotiv Pulse", "Hafen 04",
  "Sporting Orion", "Valley Forge", "Black Eagles", "Granite FC", "Riverside Athletic", "Atlas Club", "Vela Calcio", "Galaxy Rovers",
  "Monarchs FC", "Titan Town", "Highland Harriers", "Olimpia Bravo", "Real Montaña", "Spartak Zenith", "Eastwood Rangers", "Harbour City",
];
const CLUB_COLORS = ["#E63946", "#457B9D", "#2A9D8F", "#F4A261", "#8338EC", "#06D6A0", "#FF006E", "#3A86FF", "#FB5607", "#8AC926", "#FFBE0B", "#E5E5E5", "#9B5DE5", "#00BBF9", "#F15BB5", "#C1121F"];

function shuffle(list, r) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const emptyRow = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });

/** Single round-robin (circle method): n−1 rounds of n/2 fixtures [homeId, awayId]. */
export function roundRobin(ids) {
  const list = [...ids];
  const n = list.length;
  const rounds = [];
  for (let k = 0; k < n - 1; k++) {
    const fx = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      fx.push((k + i) % 2 ? [b, a] : [a, b]);
    }
    rounds.push(fx);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

/** A fresh 12-team league for a division: the user + 11 AI clubs. */
export function makeLeague(division, seed = Date.now()) {
  const r = rng((seed ^ (division * 2654435761)) >>> 0);
  const ovr = divisionInfo(division).ovr;
  const names = shuffle(CLUB_NAMES, r).slice(0, LEAGUE_SIZE - 1);
  const colors = shuffle(CLUB_COLORS, r);
  const ai = names.map((name, i) => ({
    id: `ai${i}`,
    name,
    color: colors[i % colors.length],
    // Spread from ~ovr+4 (title favourites) down to ~ovr−4 (strugglers)
    rating: Math.max(45, Math.min(95, Math.round(ovr + 4 - (8 * i) / (LEAGUE_SIZE - 2) + (r() - 0.5) * 1.6))),
    seed: Math.floor(r() * 4294967295) >>> 0,
  }));
  const teams = [{ id: USER_TEAM, user: true }, ...ai];
  const order = shuffle(teams.map((t) => t.id), r);
  const table = Object.fromEntries(teams.map((t) => [t.id, emptyRow()]));
  return { division, seed: seed >>> 0, teams, rounds: roundRobin(order), table, round: 0, results: [] };
}

export const leagueTeam = (league, id) => league?.teams.find((t) => t.id === id) || null;

/** The user's fixture in the current round. */
export function nextFixture(league) {
  if (!league || league.round >= league.rounds.length) return null;
  const fx = league.rounds[league.round].find((f) => f.includes(USER_TEAM));
  const oppId = fx[0] === USER_TEAM ? fx[1] : fx[0];
  return { round: league.round + 1, home: fx[0] === USER_TEAM, team: leagueTeam(league, oppId) };
}

function poisson(lambda, r) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 12);
  return k - 1;
}

/** Rating-based scoreline for an AI-vs-AI fixture. */
export function simulateFixture(homeRating, awayRating, r) {
  const diff = homeRating - awayRating;
  const lh = Math.max(0.2, Math.min(4, 1.35 * Math.exp(diff * 0.075) + 0.15));
  const la = Math.max(0.2, Math.min(4, 1.2 * Math.exp(-diff * 0.075)));
  return [poisson(lh, r), poisson(la, r)];
}

function applyResult(table, h, a, hg, ag) {
  const add = (id, gf, ga) => {
    const row = { ...table[id] };
    row.p++;
    row.gf += gf;
    row.ga += ga;
    if (gf > ga) {
      row.w++;
      row.pts += 3;
    } else if (gf === ga) {
      row.d++;
      row.pts += 1;
    } else row.l++;
    table[id] = row;
  };
  add(h, hg, ag);
  add(a, ag, hg);
}

/** Record the user's result (gf/ga from the user's view) and simulate the rest of the round. */
export function recordLeagueRound(league, gf, ga) {
  const fixtures = league.rounds[league.round];
  if (!fixtures) return league;
  const r = rng((league.seed + (league.round + 1) * 7919) >>> 0);
  const table = { ...league.table };
  const results = [];
  for (const [h, a] of fixtures) {
    let hg;
    let ag;
    if (h === USER_TEAM) [hg, ag] = [gf, ga];
    else if (a === USER_TEAM) [hg, ag] = [ga, gf];
    else [hg, ag] = simulateFixture(leagueTeam(league, h).rating, leagueTeam(league, a).rating, r);
    applyResult(table, h, a, hg, ag);
    results.push([h, a, hg, ag]);
  }
  return { ...league, table, round: league.round + 1, results: [...league.results, results] };
}

/** Sorted standings: pts, goal difference, goals for. */
export function standings(league, userName = "You") {
  if (!league) return [];
  return league.teams
    .map((t) => {
      const row = league.table[t.id] || emptyRow();
      return { ...t, name: t.user ? userName : t.name, ...row, gd: row.gf - row.ga };
    })
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || (a.user ? -1 : b.user ? 1 : a.name.localeCompare(b.name)))
    .map((row, i) => ({ ...row, pos: i + 1 }));
}

export const leaguePosition = (league) => standings(league).find((r) => r.user)?.pos || 0;

/** Zone of a final position in a division: "promotion" | "relegation" | null. */
export function positionZone(pos, division) {
  if (pos <= PROMO_SPOTS && division !== TOP_DIVISION) return "promotion";
  if (pos > LEAGUE_SIZE - RELEGATION_SPOTS && division !== BOTTOM_DIVISION) return "relegation";
  return null;
}

/** Season outcome for the user's final position. */
export function seasonOutcome(pos, division) {
  if (division === TOP_DIVISION && pos === 1) return { outcome: "champion", newDivision: division };
  const zone = positionZone(pos, division);
  if (zone === "promotion") return { outcome: "promoted", newDivision: division - 1 };
  if (zone === "relegation") return { outcome: "relegated", newDivision: division + 1 };
  return { outcome: "held", newDivision: division };
}

/** Bux + pack for finishing in `pos`: 1st earns 2× the division reward, 12th 0.4×. */
export function seasonReward(pos, division) {
  const info = divisionInfo(division);
  const mult = 0.4 + ((LEAGUE_SIZE - pos) / (LEAGUE_SIZE - 1)) * 1.6;
  const lower = divisionInfo(Math.min(BOTTOM_DIVISION, division + 1)).pack;
  return { bonus: Math.round((info.reward * mult) / 50) * 50, pack: pos > LEAGUE_SIZE - RELEGATION_SPOTS ? lower : info.pack };
}

// ── Career bonus for a top-3 / promotion finish ──────────────────────────────
const CAREER_PLACE_MULT = { 1: 1, 2: 0.75, 3: 0.6 };

/**
 * Share of the career league's typical club budget paid into the manager's
 * career club for a top-3 finish: 1% (Division 10) up to 6% (Elite), scaled
 * by placing. Null when the finish earns nothing.
 */
export function careerSeasonPrize(pos, division) {
  const mult = CAREER_PLACE_MULT[pos];
  if (!mult) return null;
  const d = Math.max(TOP_DIVISION, Math.min(BOTTOM_DIVISION, division));
  const share = (0.01 + (BOTTOM_DIVISION - d) * 0.005) * mult;
  return { share: Math.round(share * 10000) / 10000, ...seasonOutcome(pos, division) };
}

/** Typical club budget in the career league (median, so one rich club or a broke user doesn't skew it). */
export function careerWealth(gameState) {
  const budgets = (gameState?.teams || []).map((t) => t?.budget).filter((b) => Number.isFinite(b) && b > 0).sort((a, b) => a - b);
  if (!budgets.length) return 10000000;
  const m = Math.floor(budgets.length / 2);
  return budgets.length % 2 ? budgets[m] : (budgets[m - 1] + budgets[m]) / 2;
}

/** Money for a pending UT career reward in this career (rounded, at least 10k). */
export function careerPrizeAmount(reward, gameState) {
  if (!reward?.share) return 0;
  const raw = careerWealth(gameState) * reward.share;
  const step = raw >= 100000 ? 5000 : 1000;
  return Math.max(10000, Math.round(raw / step) * step);
}

export const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/**
 * Generate an opponent squad. With `targetRating` (a league club's strength)
 * and that club's seed, the same squad comes back every time.
 */
export function makeOpponent(pool, division, seed = Date.now(), targetRating = null) {
  const r = rng(seed);
  const jitter = Math.floor(r() * 5) - 2;
  const target = targetRating != null ? targetRating : divisionInfo(division).ovr + jitter;
  const formation = UT_FORMATIONS[Math.floor(r() * UT_FORMATIONS.length)];
  const slots = getFormationSlots(formation);
  const near = pool.rows.filter((x) => Math.abs(x.overall - target) <= 3);
  const used = new Set();
  const cards = slots.map((slot) => {
    const fits = near.filter((x) => x.position === slot.group && !used.has(x.player_id));
    const row = fits[Math.floor(r() * fits.length)] || near[Math.floor(r() * near.length)] || pool.rows[0];
    used.add(row.player_id);
    return makeCard(row, {});
  });
  const name = CLUB_NAMES[Math.floor(r() * CLUB_NAMES.length)];
  const color = CLUB_COLORS[Math.floor(r() * CLUB_COLORS.length)];
  return { name, formation, cards, rating: squadRating(cards), color };
}

// ── Engine adapters ─────────────────────────────────────────────────────────
/** Shape a set of cards like a career team so the live engine can play it. */
export function toEngineTeam({ id, name, formation, xiCards, benchCards = [], color }) {
  const slots = getFormationSlots(formation);
  const toPlayer = (c, i) => ({
    id: c.uid,
    name: c.name,
    position: c.pos,
    originalPositions: c.roles,
    overall: cardRating(c),
    pace: c.pac,
    shooting: c.sho,
    passing: c.pas,
    dribbling: c.dri,
    defending: c.def,
    physical: c.phy,
    heightCm: c.height,
    jerseyNumber: i + 1,
    playerFaceUrl: c.face,
    fitness: 100,
  });
  const players = [...xiCards.filter(Boolean).map(toPlayer), ...benchCards.filter(Boolean).map((c, i) => toPlayer(c, i + 12))];
  return {
    id,
    name,
    shortName: name.slice(0, 3).toUpperCase(),
    formation,
    teamColor: color,
    players,
    savedLineup: { formation, slots: slots.map((s, i) => ({ slotId: s.id, playerId: xiCards[i]?.uid || null })), substitutes: benchCards.filter(Boolean).map((c) => c.uid) },
  };
}

// ── SBCs ─────────────────────────────────────────────────────────────────────
export const SBCS = [
  { id: "bronze_upgrade", name: "Bronze Upgrade", desc: "Exchange 11 bronze players", req: { count: 11, tier: "bronze" }, reward: { pack: "silver" }, repeatable: true },
  { id: "silver_upgrade", name: "Silver Upgrade", desc: "Exchange 11 silver players", req: { count: 11, tier: "silver" }, reward: { pack: "gold" }, repeatable: true },
  { id: "first_xi", name: "First XI", desc: "Squad rating 65+", req: { count: 11, minRating: 65 }, reward: { pack: "premium_gold" } },
  { id: "league_pride", name: "League Pride", desc: "5+ players from one league · rating 72+", req: { count: 11, minRating: 72, sameLeague: 5 }, reward: { pack: "premium_gold" }, repeatable: true },
  { id: "nation_builder", name: "Nation Builder", desc: "4+ players from one nation · rating 74+", req: { count: 11, minRating: 74, sameNation: 4 }, reward: { bux: 20000 }, repeatable: true },
  { id: "marquee", name: "Marquee Matchups", desc: "Rating 77+ · 3 rare players", req: { count: 11, minRating: 77, rares: 3 }, reward: { pack: "rare_players" }, repeatable: true },
  { id: "elite_eleven", name: "Elite Eleven", desc: "Rating 82+", req: { count: 11, minRating: 82 }, reward: { pack: "mega" }, repeatable: true },
];

export function checkSbc(sbc, cards) {
  const req = sbc.req;
  const list = cards.filter(Boolean);
  const res = [];
  res.push({ label: `${req.count} players`, ok: list.length === req.count, value: `${list.length}/${req.count}` });
  if (req.tier) res.push({ label: `All ${req.tier}`, ok: list.length > 0 && list.every((c) => c.tier === req.tier), value: `${list.filter((c) => c.tier === req.tier).length}` });
  if (req.minRating) {
    const r = squadRating(list);
    res.push({ label: `Squad rating ${req.minRating}+`, ok: list.length === req.count && r >= req.minRating, value: `${r}` });
  }
  const maxShare = (key) => Math.max(0, ...Object.values(list.reduce((m, c) => ((m[c[key]] = (m[c[key]] || 0) + 1), m), {})));
  if (req.sameLeague) res.push({ label: `${req.sameLeague}+ from one league`, ok: maxShare("leagueId") >= req.sameLeague, value: `${maxShare("leagueId")}` });
  if (req.sameNation) res.push({ label: `${req.sameNation}+ from one nation`, ok: maxShare("nat") >= req.sameNation, value: `${maxShare("nat")}` });
  if (req.rares) {
    const n = list.filter((c) => c.rare || c.special).length;
    res.push({ label: `${req.rares}+ rare players`, ok: n >= req.rares, value: `${n}` });
  }
  return { checks: res, ok: res.every((x) => x.ok) };
}

/**
 * Cheapest valid submission from the club, whatever the card type (plain,
 * rare or special), never touching protected cards (the starting XI and
 * bench). A league or nation requirement is tried with every league or nation
 * the club has enough players of. Each try starts from the cheapest cards and
 * swaps the weakest for better ones until the challenge is met; cards that turn
 * out not to be needed are then swapped back for cheaper ones. When nothing
 * meets it, the closest try comes back (checkSbc tells what's missing).
 */
export function autoFillSbc(sbc, cards, protectedIds = new Set()) {
  const req = sbc.req;
  const rank = (c) => (c.special ? 2 : c.rare ? 1 : 0);
  const cheaper = (a, b) => cardRating(a) - cardRating(b) || rank(a) - rank(b) || (a.level || 0) - (b.level || 0);
  const pool = Object.values(cards).filter((c) => c && !protectedIds.has(c.uid) && (!req.tier || c.tier === req.tier)).sort(cheaper);
  const key = req.sameLeague ? "leagueId" : req.sameNation ? "nat" : null, need = req.sameLeague || req.sameNation || 0;
  const groups = {};
  if (key) pool.forEach((c) => (groups[c[key]] = groups[c[key]] || []).push(c));
  const isRare = (c) => c.rare || c.special;
  const attempt = (group) => {
    const inGroup = (c) => !!group && c[key] === group[0][key];
    const pick = group ? group.slice(0, need) : [];
    const spare = pool.filter((c) => !pick.includes(c));
    pick.push(...spare.splice(0, Math.max(0, req.count - pick.length)));
    const ok = () => checkSbc(sbc, pick).ok;
    // Swap the weakest that may go for the best that may come in
    for (let guard = 0; guard < 300 && spare.length && !ok(); guard++) {
      const lackRare = req.rares && pick.filter(isRare).length < req.rares, tight = pick.filter(inGroup).length <= need;
      let swap = null;
      for (const out of [...pick].sort(cheaper)) {
        if (lackRare && isRare(out)) continue;
        const fits = (c) => (!lackRare || isRare(c)) && (!group || !tight || !inGroup(out) || inGroup(c)) && (lackRare || cardRating(c) > cardRating(out));
        const at = lackRare ? spare.findIndex(fits) : spare.findLastIndex ? spare.findLastIndex(fits) : spare.length - 1 - [...spare].reverse().findIndex(fits);
        if (at >= 0 && at < spare.length) { swap = [out, at]; break; }
      }
      if (!swap) break;
      const [out, at] = swap, into = spare[at];
      pick[pick.indexOf(out)] = into;
      spare[at] = out;
      spare.sort(cheaper);
    }
    if (ok())
      for (const c of [...pick].sort((a, b) => cheaper(b, a))) {
        const i = pick.indexOf(c);
        for (const s of spare) {
          if (cheaper(s, c) >= 0) break;
          pick[i] = s;
          if (ok()) { spare[spare.indexOf(s)] = c; spare.sort(cheaper); break; }
          pick[i] = c;
        }
      }
    return { pick, ok: ok(), met: checkSbc(sbc, pick).checks.filter((x) => x.ok).length, cost: pick.reduce((t, c) => t + marketPrice(c), 0) };
  };
  const wide = Object.values(groups).filter((g) => g.length >= need).sort((a, b) => b.length - a.length);
  const largest = Object.values(groups).sort((a, b) => b.length - a.length)[0];
  const tries = (key ? (wide.length ? wide.slice(0, 12) : largest ? [largest] : [null]) : [null]).map(attempt);
  return tries.sort((a, b) => b.ok - a.ok || (a.ok ? a.cost - b.cost : b.met - a.met || b.pick.length - a.pick.length))[0].pick;
}

// ── Daily objectives ────────────────────────────────────────────────────────
const DAILY_POOL = [
  { type: "wins", label: "Win 2 Rivals matches", target: 2, reward: 1500 },
  { type: "matches", label: "Play 3 matches", target: 3, reward: 1000 },
  { type: "goals", label: "Score 6 goals", target: 6, reward: 1200 },
  { type: "packs", label: "Open 2 packs", target: 2, reward: 800 },
  { type: "sbc", label: "Complete an SBC", target: 1, reward: 2000 },
  { type: "cleansheets", label: "Keep a clean sheet", target: 1, reward: 1000 },
  { type: "upgrades", label: "Train a player", target: 1, reward: 600 },
];

export const todayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function makeDailies(key) {
  const r = rng(key.split("").reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7));
  const pool = [...DAILY_POOL];
  const out = [];
  while (out.length < 3 && pool.length) {
    const i = Math.floor(r() * pool.length);
    out.push({ ...pool.splice(i, 1)[0], progress: 0, claimed: false });
  }
  return { date: key, list: out };
}

// ── Market ───────────────────────────────────────────────────────────────────
export const MARKET_RESET_MATCHES = 3;
export const MARKET_REFRESH_STEP = 500;

/**
 * Refresh pricing: the first refresh of each 3-match period is free, then
 * 500, 1000, 1500… The counter resets every 3 matches played.
 */
export function marketRefreshInfo(state) {
  const matches = state?.stats?.matches || 0;
  const period = Math.floor(matches / MARKET_RESET_MATCHES);
  const used = state?.marketRefresh?.period === period ? state.marketRefresh.count : 0;
  return { period, used, cost: used * MARKET_REFRESH_STEP, free: used === 0, nextIn: MARKET_RESET_MATCHES - (matches % MARKET_RESET_MATCHES) };
}
export function makeMarket(pool, seed, around = 76) {
  const r = rng(seed);
  const out = [];
  const bands = [around - 8, around - 4, around, around + 2, around + 5, around + 8];
  for (let i = 0; i < 12; i++) {
    const t = bands[i % bands.length];
    const near = pool.rows.filter((x) => Math.abs(x.overall - t) <= 1);
    const row = near[Math.floor(r() * near.length)] || pool.rows[Math.floor(r() * pool.rows.length)];
    const card = makeCard(row, { rare: r() < 0.35 });
    if (!card) continue;
    out.push({ card, price: Math.round((marketPrice(card) * (0.9 + r() * 0.3)) / 50) * 50 });  }
  return out.sort((a, b) => cardRating(b.card) - cardRating(a.card));
}

// ── Card grids ───────────────────────────────────────────────────────────────
/**
 * Columns and card width for a left-aligned card grid: as many columns as fit
 * at `minW`, each card sized so a full row spans `width` exactly.
 */
export function cardGridLayout(width, minW = 72, gap = 8) {
  const cols = Math.max(1, Math.floor((width + gap) / (minW + gap)));
  // Floored to 0.1px so rounding can never push the last card onto a new row
  const cardW = width > 0 ? Math.floor(((width - gap * (cols - 1)) / cols) * 10) / 10 : minW;
  return { cols, cardW };
}

// ── Selling: quick sell vs the transfer list ─────────────────────────────────
// Quick sell: instant, any card (untradeables too), but only a small fixed value.
// Transfer list: far more bux, but the card is locked in a limited slot until
// a buyer turns up (checked after every match played), the higher the asking
// price the longer that takes, unsold cards come back after a few matches and
// the market keeps a 5% tax.
export const MARKET_TAX = 0.05;
export const TRANSFER_SLOTS = 8;
export const LISTING_MATCHES = 5;
export const LIST_OPTIONS = [
  { key: "quick", label: "Quick", mult: 0.9 },
  { key: "fair", label: "Fair", mult: 1 },
  { key: "premium", label: "Premium", mult: 1.2 },
];

const hashStr = (s) => String(s || "").split("").reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 2166136261);

/** Asking price for a listing option (rounded like real prices). */
export function listingPrice(card, mult = 1) {
  const raw = marketPrice(card) * mult;
  // Cheap cards round to 10 bux so Quick / Fair / Premium stay different prices
  const step = raw < 2000 ? 10 : 50;
  return Math.max(120, Math.round(raw / step) * step);
}

/** Bux actually received once a listing sells (after the 5% market tax). */
export const marketNet = (price) => Math.round((price || 0) * (1 - MARKET_TAX));

/**
 * How wanted a card is, 0..1: better, rarer cards have more buyers. A little
 * per-card variety (by uid) so two listings of the same rating differ.
 */
export function cardDemand(card) {
  const o = cardRating(card);
  let d = (o - 58) / 32;
  if (card?.rare) d += 0.12;
  if (card?.special) d += 0.2;
  d += ((hashStr(card?.uid || card?.pid) % 1000) / 1000 - 0.5) * 0.16;
  return Math.max(0, Math.min(1, d));
}

/**
 * Odds a listing sells before it expires (LISTING_MATCHES matches), by the
 * asking price against the card's value: Quick (90%) 75-85%, Fair (100%)
 * 45-75%, Premium (120%) 30-45%, the card's demand picking the spot in the
 * range. Between the options it slides; dearer still falls towards 10%.
 */
export function listingSellOdds(card, price) {
  const value = marketPrice(card) || 1;
  const r = (price || 0) / value;
  const d = cardDemand(card);
  const quick = 0.75 + 0.1 * d;
  const fair = 0.45 + 0.3 * d;
  const prem = 0.3 + 0.15 * d;
  const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  if (r <= 0.9) return Math.min(0.95, quick + (0.9 - r) * 0.5);
  if (r <= 1) return lerp(quick, fair, (r - 0.9) / 0.1);
  if (r <= 1.2) return lerp(fair, prem, (r - 1) / 0.2);
  return Math.max(0.1, lerp(prem, 0.1, (r - 1.2) / 0.3));
}

/** Chance a listing sells after each match (the per-match share of listingSellOdds). */
export function listingSellChance(card, price) {
  const odds = listingSellOdds(card, price);
  return 1 - Math.pow(1 - odds, 1 / LISTING_MATCHES);
}

/** Expected matches until a listing sells (capped by the listing length). */
export function expectedSellMatches(card, price) {
  const p = listingSellChance(card, price);
  let e = 0;
  let left = 1;
  for (let k = 1; k <= LISTING_MATCHES; k++) {
    e += k * left * p;
    left *= 1 - p;
  }
  return { matches: e / Math.max(1e-9, 1 - left), sellOdds: 1 - left };
}

/**
 * Run the transfer list after a match. `matches` is the total matches played
 * (after this one); outcomes are deterministic per card + match so a replayed
 * reducer never gives a different result.
 * @returns { list, sold: [{card, price, net}], expired: [card], bux }
 */
export function processTransferList(list, matches) {
  const keep = [];
  const sold = [];
  const expired = [];
  let bux = 0;
  for (const l of list || []) {
    if (!l?.card) continue;
    const played = matches - (l.listedAt ?? matches);
    if (played <= 0) {
      keep.push(l);
      continue;
    }
    const r = rng((hashStr(l.card.uid) ^ Math.imul(matches + 1, 2654435761)) >>> 0);
    r();
    if (r() < listingSellChance(l.card, l.price)) {
      const net = marketNet(l.price);
      bux += net;
      sold.push({ card: l.card, price: l.price, net });
    } else if (played >= LISTING_MATCHES) expired.push(l.card);
    else keep.push(l);
  }
  return { list: keep, sold, expired, bux };
}

// ── Match rewards ────────────────────────────────────────────────────────────
/** Bux for a Rivals match, itemised: result share of the division fee, goals, clean sheet. */
export function matchRewardBreakdown(division, gf, ga) {
  const base = 400 + (10 - division) * 110;
  const share = gf > ga ? 1 : gf === ga ? 0.5 : 0.25;
  const result = Math.round(base * share);
  const goals = gf * 60;
  const cleanSheet = ga === 0 ? 100 : 0;
  return { base, result, goals, cleanSheet, total: result + goals + cleanSheet };
}

export const matchReward = (division, gf, ga) => matchRewardBreakdown(division, gf, ga).total;

// ── Post-match player ratings ────────────────────────────────────────────────
const RATING_WEIGHTS = {
  key_pass: 0.25,
  shot_on_target: 0.15,
  shot_off_target: -0.05,
  save: 0.3,
  blocked_shot: 0.2,
  clearance: 0.1,
  aerial_duel_won: 0.08,
  ball_recovery: 0.1,
  tackle_won: 0.15,
  interception: 0.15,
  foul: -0.1,
  foul_won: 0.05,
  offside: -0.05,
  yellow_card: -0.3,
  red_card: -1.5,
};

/**
 * Match ratings (3.0–10.0) for one side from the live engine's events.
 * players: [{ id, name, pos, ovr }]; gf/ga from that side's view.
 */
export function utMatchRatings({ events = [], players = [], teamId, gf = 0, ga = 0 }) {
  const ids = new Set(players.map((p) => p.id));
  const stat = {};
  const get = (id) => (stat[id] = stat[id] || { goals: 0, assists: 0, score: 0 });
  for (const e of events) {
    if (e.type === "goal") {
      if (e.teamId === teamId && ids.has(e.playerId)) {
        get(e.playerId).goals++;
        get(e.playerId).score += 1.1;
      }
      if (e.teamId === teamId && ids.has(e.assistId)) {
        get(e.assistId).assists++;
        get(e.assistId).score += 0.45;
      }
      continue;
    }
    const w = RATING_WEIGHTS[e.type];
    if (w && ids.has(e.playerId)) get(e.playerId).score += w;
  }
  const res = gf > ga ? 0.4 : gf === ga ? 0 : -0.35;
  return players
    .map((p) => {
      const s = get(p.id);
      let v = 6.1 + res + s.score + ((p.ovr || 70) - 75) * 0.02;
      if (p.pos === "GK") v += ga === 0 ? 0.9 : -0.25 * Math.max(0, ga - 1);
      else if (p.pos === "DEF") v += ga === 0 ? 0.5 : -0.15 * ga;
      v += ((hashStr(`${p.id}`) % 61) - 30) / 100;
      return { ...p, goals: s.goals, assists: s.assists, rating: Math.round(Math.max(3, Math.min(10, v)) * 10) / 10 };
    })
    .sort((a, b) => b.rating - a.rating);
}

// ── Form ─────────────────────────────────────────────────────────────────────
/** The user's results this season straight from the league log (works on old saves). */
export function seasonForm(league) {
  const out = [];
  (league?.results || []).forEach((round, i) => {
    const fx = (round || []).find(([h, a]) => h === USER_TEAM || a === USER_TEAM);
    if (!fx) return;
    const [h, a, hg, ag] = fx;
    const home = h === USER_TEAM;
    const gf = home ? hg : ag;
    const ga = home ? ag : hg;
    const opp = leagueTeam(league, home ? a : h);
    out.push({ round: i + 1, gf, ga, res: gf > ga ? "w" : gf === ga ? "d" : "l", opponent: opp?.name || "", color: opp?.color || "#888", home, division: league.division });
  });
  return out;
}
