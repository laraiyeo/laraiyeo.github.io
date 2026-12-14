/**
 * utCore.js — offline Ultimate Team: cards, packs, chemistry, squad rating,
 * Division Rivals ladder, SBCs, market, upgrades and daily objectives.
 *
 * Rules follow EA FC's single-player loop (chemistry thresholds club 2/4/7,
 * league 3/5/8, nation 2/5/8 → max 3 per player, 33 per squad) with a
 * Real Football Manager Tycoon-style card levelling/merge layer.
 */
import { getFormationSlots, isNaturalIn, ROLE_GROUP } from "../utils/formations";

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

/** Build a card from a database player row. */
export function makeCard(row, opts = {}) {
  if (!row) return null;
  const boost = opts.boost || 0;
  const ovr = Math.min(99, (row.overall || 50) + boost);
  const sb = (v) => Math.min(99, (v || 40) + boost);
  return {
    uid: newUid(),
    pid: String(row.player_id),
    name: row.short_name,
    ovr,
    baseOvr: row.overall,
    pos: row.position || "MID",
    roles: row.original_positions || "",
    nat: row.nationality || "",
    club: row.team_name || "",
    clubId: String(row.team_id || ""),
    league: row.league_name || "",
    leagueId: String(row.league_id || ""),
    face: row.player_face_url || "",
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

/** Price on the (offline) transfer market. */
export function marketPrice(c) {
  if (!c) return 0;
  const o = cardRating(c);
  let p = 200 * Math.pow(1.24, o - 60);
  if (c.rare) p *= 1.25;
  if (c.special) p *= 2.2;
  if (o < 60) p = 150 + o;
  return Math.max(150, Math.round(p / 50) * 50);
}

export function upgradeCost(c) {
  const mult = c.special ? 3 : c.tier === "gold" ? 2 : c.tier === "silver" ? 1.2 : 0.7;
  return Math.round((400 * (c.level + 1) * mult) / 50) * 50;
}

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
export const PACKS = [
  { id: "bronze", name: "Bronze Pack", price: 750, items: 6, tiers: { bronze: 1 }, rare: 1, color: ["#D9A066", "#6E3E14"], desc: "6 bronze players, 1 rare" },
  { id: "silver", name: "Silver Pack", price: 2500, items: 6, tiers: { silver: 1 }, rare: 1, color: ["#E3E8EE", "#7F8B99"], desc: "6 silver players, 1 rare" },
  { id: "gold", name: "Gold Pack", price: 7500, items: 6, tiers: { gold: 0.85, silver: 0.15 }, rare: 1, color: ["#F4DC8C", "#A97A12"], desc: "6 players, mostly gold" },
  { id: "premium_gold", name: "Premium Gold", price: 15000, items: 9, tiers: { gold: 1 }, rare: 3, inform: 0.04, color: ["#FFE27A", "#8C6510"], desc: "9 gold players, 3 rare" },
  { id: "rare_players", name: "Rare Players", price: 32000, items: 9, tiers: { gold: 1 }, rare: 9, guarantee: 82, inform: 0.07, color: ["#2B2B2B", "#C9A227"], desc: "9 rare golds, one 82+" },
  { id: "mega", name: "Mega Pack", price: 60000, items: 15, tiers: { gold: 1 }, rare: 8, guarantee: 84, guarantees: 2, inform: 0.1, color: ["#6B2BD9", "#1C0B45"], desc: "15 players, two 84+" },
];
export const PACK_BY_ID = Object.fromEntries(PACKS.map((p) => [p.id, p]));
export const FREE_PACK_ID = "gold";

function pickRow(pool, tier, r, minOvr = 0) {
  const list = pool.byTier[tier]?.length ? pool.byTier[tier] : pool.rows;
  // Higher-rated players are rarer: accept with probability falling per OVR point
  for (let tries = 0; tries < 12; tries++) {
    const row = list[Math.floor(r() * list.length)];
    if (!row || row.overall < minOvr) continue;
    const floor = tier === "gold" ? 75 : tier === "silver" ? 65 : 50;
    const keep = Math.pow(0.84, Math.max(0, row.overall - floor - 2));
    if (r() < keep || tries === 11) return row;
  }
  return list[0];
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

export const ODDS_THRESHOLDS = [75, 80, 83, 85, 88];
const oddsCache = new WeakMap();

/** Monte-Carlo pack odds (memoised per pool + pack). */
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
    avg += cards.reduce((s, c) => s + cardRating(c), 0) / cards.length;
  }
  const res = {
    sims,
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
    else if (c.special === "hero") pts = 3;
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
  "Thunder Bay", "Racing Solaris", "FC Polaris", "Vanguard Town", "Emerald Rovers", "Golden Lions", "Kingsport Albion", "Ajax Meridian",
  "Steel City", "Phoenix Rangers", "Coastal Wanderers", "Borussia Kraft", "Deportivo Sol", "Celtic Mist", "Lokomotiv Pulse", "Hafen 04",
  "Sporting Orion", "Valley Forge", "Black Eagles", "Granite FC", "Riverside Athletic", "Atlas Club", "Juventus Vela", "Galaxy Rovers",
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

/** Coins + pack for finishing in `pos`: 1st earns 2× the division reward, 12th 0.4×. */
export function seasonReward(pos, division) {
  const info = divisionInfo(division);
  const mult = 0.4 + ((LEAGUE_SIZE - pos) / (LEAGUE_SIZE - 1)) * 1.6;
  const lower = divisionInfo(Math.min(BOTTOM_DIVISION, division + 1)).pack;
  return { bonus: Math.round((info.reward * mult) / 50) * 50, pack: pos > LEAGUE_SIZE - RELEGATION_SPOTS ? lower : info.pack };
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
  { id: "nation_builder", name: "Nation Builder", desc: "4+ players from one nation · rating 74+", req: { count: 11, minRating: 74, sameNation: 4 }, reward: { coins: 20000 }, repeatable: true },
  { id: "marquee", name: "Marquee Matchups", desc: "Rating 77+ · 3 rare players", req: { count: 11, minRating: 77, rares: 3 }, reward: { pack: "rare_players" }, repeatable: true },
  { id: "elite_eleven", name: "Elite Eleven", desc: "Rating 82+", req: { count: 11, minRating: 82 }, reward: { pack: "mega" }, repeatable: true },
];

export function checkSbc(sbc, cards) {
  const req = sbc.req;
  const list = cards.filter(Boolean);
  const res = [];
  res.push({ label: `${req.count} players`, ok: list.length === req.count, value: `${list.length}/${req.count}` });
  if (req.tier) res.push({ label: `All ${req.tier}`, ok: list.length > 0 && list.every((c) => c.tier === req.tier && !c.special), value: `${list.filter((c) => c.tier === req.tier).length}` });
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
 * Cheapest valid submission from the club, never touching protected cards
 * (the starting XI and bench). Greedy: start from the cheapest cards that
 * satisfy group constraints, then upgrade the weakest pick until the rating
 * and rare requirements are met.
 */
export function autoFillSbc(sbc, cards, protectedIds = new Set()) {
  const req = sbc.req;
  let pool = Object.values(cards).filter((c) => !protectedIds.has(c.uid) && !c.special);
  if (req.tier) pool = pool.filter((c) => c.tier === req.tier);
  pool.sort((a, b) => cardRating(a) - cardRating(b));
  let core = [];
  if (req.sameLeague || req.sameNation) {
    const key = req.sameLeague ? "leagueId" : "nat";
    const need = req.sameLeague || req.sameNation;
    const groups = pool.reduce((m, c) => ((m[c[key]] = m[c[key]] || []).push(c), m), {});
    const best = Object.values(groups).sort((a, b) => b.length - a.length)[0] || [];
    core = [...best].sort((a, b) => cardRating(b) - cardRating(a)).slice(0, need);
  }
  const rest = pool.filter((c) => !core.includes(c));
  let pick = [...core, ...rest.slice(0, req.count - core.length)];
  let spare = rest.slice(req.count - core.length);
  let guard = 0;
  while (!checkSbc(sbc, pick).ok && spare.length && guard++ < 300) {
    const needRare = req.rares && pick.filter((c) => c.rare).length < req.rares;
    let idx = needRare ? spare.findIndex((c) => c.rare) : spare.length - 1;
    if (idx < 0) idx = spare.length - 1;
    const cand = spare.splice(idx, 1)[0];
    let weakest = -1;
    pick.forEach((c, i) => {
      if (i < core.length) return;
      if (needRare && c.rare) return;
      if (weakest < 0 || cardRating(c) < cardRating(pick[weakest])) weakest = i;
    });
    if (weakest < 0) break;
    pick[weakest] = cand;
  }
  return pick;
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
