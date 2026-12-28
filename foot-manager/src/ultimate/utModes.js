/**
 * utModes.js — the rest of Ultimate Team's modes (pure logic; the 3v3 Ladder
 * is in utLadder.js, My Player in utCareer.js):
 *
 *   Knockout Cup   sixteen clubs, four rounds, your squad. Win it: a trophy.
 *   Draft          pick an XI one position at a time from five cards each,
 *                  then see how far it goes: four matches, lose and it's over.
 *   Shootout       penalties you take and save yourself, three a day.
 *   Evolutions     a card earns its own upgrade by playing matches.
 *   Season track   XP from everything above, thirty rewards a month.
 *
 * state.cup, .draft, .pens, .evo, .track; every one is optional, so older
 * saves need no migration. All rewards are banked by the reducer.
 */
import { rng, cardRating, makeCard, divisionInfo, CLUB_NAMES, UT_FORMATIONS, tierOf } from "./utCore";
import { ladderDivisionMult } from "./utLadder";
import { getFormationSlots, isNaturalIn } from "../utils/formations";
import { isLockedCard, myPlayerAfterRivals } from "./utCareer";

const round50 = (v) => Math.round(v / 50) * 50;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hashStr = (s) => String(s || "").split("").reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 2166136261);
const COLORS = ["#E63946", "#457B9D", "#2A9D8F", "#F4A261", "#8338EC", "#06D6A0", "#FF006E", "#3A86FF", "#FB5607", "#8AC926", "#FFBE0B", "#9B5DE5", "#00BBF9", "#C1121F", "#F15BB5", "#E5E5E5"];

function shuffle(list, r) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Knockout Cup ─────────────────────────────────────────────────────────────
export const CUP_ME = "me";
export const CUP_ROUNDS = [
  { name: "Round of 16", short: "R16", coins: 500, offset: -2 },
  { name: "Quarter-final", short: "QF", coins: 800, offset: 1 },
  { name: "Semi-final", short: "SF", coins: 1300, offset: 3 },
  { name: "Final", short: "Final", coins: 3000, offset: 5 },
];
export const CUP_ENTRY = 2500;
export const CUP_NAME = "Ultimate Cup";

/** Coins (and the final's pack) for winning a round. */
export function cupReward(round, division = 10) {
  const def = CUP_ROUNDS[round];
  if (!def) return { coins: 0, pack: null };
  return { coins: round50(def.coins * ladderDivisionMult(division)), pack: round === CUP_ROUNDS.length - 1 ? (division <= 3 ? "rare_players" : division <= 6 ? "premium_gold" : "gold") : null };
}

/** Today's free entry is still there / what the next one costs. */
export const cupEntry = (state, day) => ({ free: state?.cup?.day !== day, cost: state?.cup?.day !== day ? 0 : CUP_ENTRY });

/** A fresh draw: you and fifteen others, stronger the later you could meet them. */
export function makeCup(division, seed) {
  const r = rng(seed >>> 0), base = divisionInfo(division).ovr;
  const names = shuffle(CLUB_NAMES, r), colors = shuffle(COLORS, r);
  const club = (i, offset) => ({ id: `c${i}`, name: names[i], color: colors[i % colors.length], rating: clamp(Math.round(base + offset + (r() - 0.5) * 2), 45, 95), seed: Math.floor(r() * 4294967295) >>> 0 });
  // Slot 0 is you; 1 your first tie; 2-3, 4-7 and 8-15 hold who can come next
  const teams = [{ id: CUP_ME, user: true }];
  for (let i = 1; i < 16; i++) {
    const round = i < 2 ? 0 : i < 4 ? 1 : i < 8 ? 2 : 3;
    teams.push(club(i, CUP_ROUNDS[round].offset - (i % 2 && round ? 3 : 0)));
  }
  const ties = [];
  for (let i = 0; i < 16; i += 2) ties.push({ a: teams[i].id, b: teams[i + 1].id });
  return { seed: seed >>> 0, division, teams, rounds: [ties], round: 0, out: false, won: false };
}

export const cupTeam = (run, id) => run?.teams.find((t) => t.id === id) || null;

/** Who you play next: { round, team, name } or null when you're out (or have won it). */
export function cupNext(run) {
  if (!run || run.out || run.won) return null;
  const tie = run.rounds[run.round]?.find((t) => t.a === CUP_ME || t.b === CUP_ME);
  return tie ? { round: run.round, team: cupTeam(run, tie.a === CUP_ME ? tie.b : tie.a), name: CUP_ROUNDS[run.round].name } : null;
}

function goals(lambda, r) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 9);
  return k - 1;
}

/** Your result goes in, the other ties are played, the next round is drawn. */
export function cupAfter(run, { gf, ga, pens = null }) {
  if (!cupNext(run)) return run;
  const r = rng((run.seed + (run.round + 1) * 104729) >>> 0);
  const won = pens ? pens.me > pens.opp : gf > ga;
  const ties = run.rounds[run.round].map((t) => {
    if (t.a === CUP_ME || t.b === CUP_ME) {
      const home = t.a === CUP_ME, res = { ag: home ? gf : ga, bg: home ? ga : gf, w: won ? CUP_ME : home ? t.b : t.a };
      return { ...t, ...res, ...(pens ? { ap: home ? pens.me : pens.opp, bp: home ? pens.opp : pens.me } : {}) };
    }
    const d = cupTeam(run, t.a).rating - cupTeam(run, t.b).rating;
    const ag = goals(clamp(1.35 * Math.exp(d * 0.07), 0.2, 4), r), bg = goals(clamp(1.35 * Math.exp(-d * 0.07), 0.2, 4), r);
    if (ag !== bg) return { ...t, ag, bg, w: ag > bg ? t.a : t.b };
    const first = r() < 0.5 + d * 0.01, k = 3 + Math.floor(r() * 3);
    return { ...t, ag, bg, ap: first ? k : k - 1, bp: first ? k - 1 : k, w: first ? t.a : t.b };
  });
  const rounds = [...run.rounds.slice(0, run.round), ties];
  const last = run.round >= CUP_ROUNDS.length - 1;
  if (!last) {
    const next = [];
    for (let i = 0; i < ties.length; i += 2) next.push({ a: ties[i].w, b: ties[i + 1].w });
    rounds.push(next);
  }
  return { ...run, rounds, out: !won, won: won && last, round: won && !last ? run.round + 1 : run.round };
}

// ── Draft ────────────────────────────────────────────────────────────────────
export const DRAFT_COST = 10000;
export const DRAFT_OPTIONS = 5;
export const DRAFT_NAME = "Draft Champions";
/** Rating of each opponent, and what the run is worth after so many wins. */
export const DRAFT_ROUNDS = [77, 81, 84, 87];
export const DRAFT_REWARDS = [
  { coins: 1500, pack: null },
  { coins: 3000, pack: "silver" },
  { coins: 5000, pack: "gold" },
  { coins: 8000, pack: "premium_gold" },
  { coins: 12000, pack: "rare_players" },
];
export const draftEntry = (state, day) => ({ free: state?.draft?.day !== day, cost: state?.draft?.day !== day ? 0 : DRAFT_COST });

/** The formations on offer in a run. */
export const draftFormations = (seed) => shuffle(UT_FORMATIONS, rng((seed ^ 0x51ed) >>> 0)).slice(0, 4);

/** The order the eleven slots are picked in: two star picks first. */
export const draftOrder = (formation, seed) => shuffle(getFormationSlots(formation).map((_, i) => i), rng((seed ^ 0x9e37) >>> 0));

const BANDS = [[86, 95], [84, 90], [80, 87], [77, 85]];
/**
 * Five cards for pick `step` (0-10) of a run: always the same five for the
 * same run, all of them at home in the slot, none of them picked already.
 */
export function draftOptions(pool, run) {
  if (!pool?.rows?.length || !run?.formation || run.step >= 11) return [];
  const slots = getFormationSlots(run.formation), slot = slots[draftOrder(run.formation, run.seed)[run.step]];
  const r = rng((run.seed + (run.step + 1) * 7907) >>> 0);
  const taken = new Set(Object.values(run.picks || {}).map((c) => String(c.pid)));
  const fits = (x) => !taken.has(String(x.player_id)) && isNaturalIn({ originalPositions: x.original_positions || "", position: x.position || "MID" }, slot.role);
  const out = [];
  for (let n = 0; n < DRAFT_OPTIONS; n++) {
    // One to build around at the first two picks, then a mix
    let [lo, hi] = run.step < 2 ? BANDS[n < 3 ? 0 : 1] : BANDS[n === 0 ? 1 : n < 3 ? 2 : 3], list = [];
    for (let w = 0; w < 8 && !list.length; w++) list = pool.rows.filter((x) => x.overall >= lo - w * 3 && x.overall <= hi && !out.some((o) => o.player_id === x.player_id) && fits(x));
    if (!list.length) list = pool.rows.filter((x) => x.position === slot.group && !out.some((o) => o.player_id === x.player_id) && !taken.has(String(x.player_id)));
    const row = list[Math.floor(r() * list.length)];
    if (row) out.push(row);
  }
  return out.map((row, i) => ({ ...makeCard(row, { rare: true, untradeable: true }), uid: `d${run.seed.toString(36)}_${run.step}_${i}` })).sort((a, b) => cardRating(b) - cardRating(a));
}

/** The drafted XI in slot order: [{ slot, role, card }]. */
export const draftXi = (run) => (run?.formation ? getFormationSlots(run.formation).map((slot, i) => ({ slot, role: slot.role, card: run.picks?.[i] || null })) : []);

/** Five for the bench, the same every match of the run (they come with the draft). */
export function draftBench(pool, run) {
  const r = rng((run.seed ^ 0xbe11c4) >>> 0), used = new Set(Object.values(run.picks || {}).map((c) => String(c.pid)));
  return ["GK", "DEF", "MID", "MID", "FWD"].map((pos, i) => {
    const list = pool.rows.filter((x) => x.position === pos && x.overall >= 76 && x.overall <= 80 && !used.has(String(x.player_id)));
    const row = list[Math.floor(r() * list.length)];
    if (!row) return null;
    used.add(String(row.player_id));
    return { ...makeCard(row, {}), uid: `d${run.seed.toString(36)}_b${i}` };
  }).filter(Boolean);
}

/** Next opponent of a drafted team: { round, team } or null. */
export function draftNext(run) {
  if (!run || run.step < 11 || run.over) return null;
  const r = rng((run.seed + (run.wins + 1) * 31337) >>> 0);
  return { round: run.wins, name: `Match ${run.wins + 1} of ${DRAFT_ROUNDS.length}`, team: { id: `draft${run.wins}`, name: CLUB_NAMES[Math.floor(r() * CLUB_NAMES.length)], color: COLORS[Math.floor(r() * COLORS.length)], rating: DRAFT_ROUNDS[run.wins], seed: Math.floor(r() * 4294967295) >>> 0 } };
}

// ── Penalty shootout ─────────────────────────────────────────────────────────
export const PENS_ATTEMPTS = 3;
export const PENS_BASE = 500;
export const pensStatus = (state, day) => {
  const p = state?.pens || {}, today = p.day === day;
  const used = today ? p.used || 0 : 0;
  return { used, left: Math.max(0, PENS_ATTEMPTS - used), streak: p.open ? 0 : p.streak || 0, best: p.best || 0, played: p.played || 0, won: p.won || 0, open: today && !!p.open };
};
/** A win pays more the longer the run of wins; every fifth adds a pack. */
export function pensReward(streak, division = 10) {
  const n = Math.max(1, streak);
  return { coins: round50((PENS_BASE + 150 * Math.min(5, n - 1)) * ladderDivisionMult(division)), pack: n % 5 === 0 ? "gold" : null };
}

/** Where the power bar should be stopped: [from, to] of 0..1, wider for a better striker. */
export const sweetSpot = (sho = 60) => {
  const w = 0.12 + clamp((sho - 45) / 50, 0, 1) * 0.16;
  return [0.72 - w / 2, 0.72 + w / 2];
};

/**
 * Your kick. aim: x −1 (left post) .. 1, y 0 (ground) .. 1 (bar); power 0..1
 * where the bar was stopped; sho: his shooting; keeper: rating; r: rng.
 * → { result: "goal" | "saved" | "over" | "wide" | "post", x, y, dive }
 */
export function takePenalty({ aim, power, sho = 60, keeper = 70 }, r) {
  const [lo, hi] = sweetSpot(sho), off = power < lo ? lo - power : power > hi ? power - hi : 0;
  // Off the sweet spot it goes astray: too hard climbs, too soft drifts back to the middle
  const wild = 0.05 + off * 0.9 + (90 - Math.min(90, sho)) * 0.0016;
  let x = aim.x + (r() - 0.5) * 2 * wild, y = aim.y + (r() - 0.5) * wild + (power > hi ? off * 1.5 : 0);
  if (power < lo) x *= 1 - off * 0.5;
  // The keeper makes his mind up early; a soft one he can wait for
  const reads = 0.22 + (keeper - 60) * 0.004 + (power < lo ? off * 1.1 : 0);
  const zone = x < -0.33 ? -1 : x > 0.33 ? 1 : 0;
  const dive = r() < reads ? zone : [-1, 1, -1, 1, 0][Math.floor(r() * 5)];
  if (y > 1.06) return { result: "over", x, y, dive };
  if (Math.abs(x) > 1.05) return { result: "wide", x, y, dive };
  if (Math.abs(x) > 0.98 || y > 0.99) return { result: r() < 0.5 ? "goal" : "post", x, y, dive };
  if (dive === zone) {
    // Right way: the corners still beat him
    const far = clamp((Math.abs(x) - 0.55) / 0.43, 0, 1), high = clamp((y - 0.55) / 0.42, 0, 1), pace = clamp((power - 0.35) / 0.5, 0, 1);
    const stop = clamp(0.72 - far * 0.42 - high * 0.34 - pace * 0.12 + (keeper - 75) * 0.006, 0.05, 0.97);
    if (r() < stop) return { result: "saved", x, y: clamp(y, 0, 1), dive };
  }
  return { result: "goal", x, y: clamp(y, 0, 1), dive };
}

/** Their kick, before you choose: where it goes, and what the run-up gives away (right two times in three). */
export function theirPenalty({ sho = 70 }, r) {
  const zone = [-1, -1, 1, 1, 0][Math.floor(r() * 5)], hint = r() < 0.66 ? zone : [-1, 0, 1].filter((z) => z !== zone)[Math.floor(r() * 2)];
  const miss = r() < 0.09 - (sho - 60) * 0.001;
  return { zone, hint, x: zone * (0.45 + r() * 0.5) + (zone ? 0 : (r() - 0.5) * 0.4), y: 0.08 + r() * 0.85, miss: miss ? (r() < 0.5 ? "over" : "wide") : null };
}
/** You dive (−1, 0, 1): → { result }. */
export function savePenalty(kick, dive, { keeper = 70 }, r) {
  if (kick.miss) return { result: kick.miss };
  if (dive !== kick.zone) return { result: "goal" };
  const stop = clamp(0.86 - clamp((Math.abs(kick.x) - 0.55) / 0.43, 0, 1) * 0.3 - clamp((kick.y - 0.6) / 0.4, 0, 1) * 0.25 + (keeper - 75) * 0.006, 0.2, 0.95);
  return { result: r() < stop ? "saved" : "goal" };
}

/** Best of five, then sudden death. mine / theirs: [true | false]; → "me" | "opp" | null. */
export function shootoutWinner(mine, theirs, n = 5) {
  const a = mine.filter(Boolean).length, b = theirs.filter(Boolean).length;
  if (mine.length <= n && theirs.length <= n) {
    if (a > b + (n - theirs.length)) return "me";
    if (b > a + (n - mine.length)) return "opp";
    if (mine.length < n || theirs.length < n) return null;
  }
  return mine.length === theirs.length && a !== b ? (a > b ? "me" : "opp") : null;
}

// ── Evolutions ───────────────────────────────────────────────────────────────
/** pos: who can take it · max: highest rating · tasks: with him in your team (Rivals or the Cup). */
export const EVOLUTIONS = [
  { id: "prospect", name: "Rising Prospect", icon: "trending-up", cost: 1500, pos: null, max: 70, tasks: [["apps", 3]], ovr: 4, stats: { pac: 4, sho: 4, pas: 4, dri: 4, def: 4, phy: 4, gk: 4 }, desc: "Any player rated 70 or lower" },
  { id: "finisher", name: "Clinical Finisher", icon: "flash", cost: 4000, pos: ["FWD"], max: 84, tasks: [["apps", 4], ["goals", 3]], ovr: 2, stats: { sho: 6, pac: 3, dri: 2 }, desc: "A forward rated 84 or lower" },
  { id: "maestro", name: "Midfield Maestro", icon: "git-network", cost: 4000, pos: ["MID"], max: 84, tasks: [["apps", 4], ["assists", 2]], ovr: 2, stats: { pas: 6, dri: 4, sho: 2 }, desc: "A midfielder rated 84 or lower" },
  { id: "wall", name: "Brick Wall", icon: "shield", cost: 4000, pos: ["DEF"], max: 84, tasks: [["apps", 4], ["cleansheets", 2]], ovr: 2, stats: { def: 6, phy: 5, pac: 2 }, desc: "A defender rated 84 or lower" },
  { id: "hands", name: "Safe Hands", icon: "hand-left", cost: 3500, pos: ["GK"], max: 84, tasks: [["apps", 4], ["cleansheets", 2]], ovr: 2, stats: { gk: 4 }, desc: "A goalkeeper rated 84 or lower" },
  { id: "speed", name: "Speed Merchant", icon: "speedometer", cost: 6000, pos: ["DEF", "MID", "FWD"], max: 82, tasks: [["apps", 5], ["wins", 3]], ovr: 2, stats: { pac: 9, dri: 3 }, desc: "An outfield player rated 82 or lower" },
  { id: "icon", name: "Road to Glory", icon: "star", cost: 15000, pos: null, max: 88, tasks: [["apps", 8], ["wins", 5], ["goals", 1]], ovr: 3, stats: { pac: 3, sho: 3, pas: 3, dri: 3, def: 3, phy: 3, gk: 3 }, desc: "Any player rated 88 or lower" },
];
export const EVO_BY_ID = Object.fromEntries(EVOLUTIONS.map((e) => [e.id, e]));
export const EVO_SLOTS = 2;
export const EVO_PER_CARD = 2;
export const EVO_TASK = { apps: "Matches played", goals: "Goals", assists: "Assists", cleansheets: "Clean sheets", wins: "Wins" };

/** Why this card can't take that evolution, or null. */
export function evoProblem(state, evo, card) {
  if (!evo || !card) return "Pick a player.";
  const active = (state.evo?.active || []).filter((a) => state.cards[a.uid]);
  if (active.length >= EVO_SLOTS) return `Only ${EVO_SLOTS} evolutions can run at a time.`;
  if (active.some((a) => a.uid === card.uid)) return "He is already on an evolution.";
  if (isLockedCard(card)) return "My Player grows with stars instead.";
  if ((card.evos || []).length >= EVO_PER_CARD) return `A card can evolve ${EVO_PER_CARD} times.`;
  if ((card.evos || []).includes(evo.id)) return "He has already done this one.";
  if (evo.pos && !evo.pos.includes(card.pos)) return `${evo.desc} only.`;
  if (cardRating(card) > evo.max) return `Rated above ${evo.max}.`;
  return null;
}

/** The card with the evolution's upgrade on it. */
export function evolveCard(card, evo) {
  const up = (k) => (card[k] == null ? card[k] : Math.min(99, card[k] + (evo.stats[k] || 0)));
  const ovr = Math.min(99, card.ovr + evo.ovr);
  return {
    ...card, ovr, tier: tierOf(ovr), pac: up("pac"), sho: up("sho"), pas: up("pas"), dri: up("dri"), def: up("def"), phy: up("phy"),
    gk: card.gk ? card.gk.map(([k, v]) => [k, Math.min(99, v + (evo.stats.gk || 0))]) : card.gk,
    evos: [...(card.evos || []), evo.id],
  };
}

export const evoDone = (a) => (EVO_BY_ID[a?.id]?.tasks || []).every(([k, n]) => (a.progress?.[k] || 0) >= n);

/** A match moves the evolutions of everyone who played in it. */
export function evoAfterMatch(state, { gf = 0, ga = 0, won = gf > ga, goals = [], appeared, xi }) {
  const active = state.evo?.active;
  if (!active?.length) return state;
  const ids = new Set(Array.isArray(appeared) ? appeared.map((p) => p.id) : xi || []);
  const next = active.map((a) => {
    if (!ids.has(a.uid) || !state.cards[a.uid]) return a;
    const mine = goals.filter((g) => g && g.mine !== false);
    const add = { apps: 1, goals: mine.filter((g) => (g.pid ?? g.uid) === a.uid).length, assists: mine.filter((g) => (g.aid ?? g.assistUid) === a.uid).length, cleansheets: ga === 0 ? 1 : 0, wins: won ? 1 : 0 };
    const progress = { ...a.progress };
    for (const [k, n] of EVO_BY_ID[a.id]?.tasks || []) progress[k] = Math.min(n, (progress[k] || 0) + add[k]);
    return { ...a, progress };
  });
  return { ...state, evo: { ...state.evo, active: next } };
}

// ── Season track ─────────────────────────────────────────────────────────────
export const TRACK_LEVELS = 30;
export const TRACK_XP = 250;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}`;
/** What each level gives: coins, with a pack every third and a big one every tenth. */
export function trackReward(level) {
  if (level % 10 === 0) return { coins: 0, pack: { 10: "premium_gold", 20: "rare_players", 30: "mega" }[level] || "gold" };
  if (level % 3 === 0) return { coins: 0, pack: level < 10 ? "silver" : level < 20 ? "gold" : "premium_gold" };
  return { coins: 400 + level * 50, pack: null };
}
/** { month, xp, level, into, claimed: [levels], ready: [levels] } for this month. */
export function trackStatus(state, month = monthKey()) {
  const t = state?.track?.month === month ? state.track : { month, xp: 0, claimed: [] };
  const level = Math.min(TRACK_LEVELS, Math.floor(t.xp / TRACK_XP)), claimed = t.claimed || [];
  return { month, xp: t.xp, level, into: level >= TRACK_LEVELS ? TRACK_XP : t.xp - level * TRACK_XP, claimed, ready: Array.from({ length: level }, (_, i) => i + 1).filter((l) => !claimed.includes(l)) };
}
/** XP an action was worth (0 if it changed nothing). */
export function xpFor(action) {
  const won = action.pens ? action.pens.me > action.pens.opp : action.gf > action.ga;
  switch (action.type) {
    case "MATCH_RESULT": return 100 + (won ? 50 : 0) + 10 * Math.min(5, action.gf || 0);
    case "CUP_RESULT": return 100 + (won ? 75 : 0);
    case "DRAFT_RESULT": return 90 + (won ? 60 : 0);
    case "LADDER_PLAY": return won ? 40 : 15;
    case "PENS_RESULT": return action.win ? 60 : 25;
    case "SBC_DONE": return 80;
    case "CLAIM_DAILY": return 60;
    case "EVO_CLAIM": return 100;
    default: return 0;
  }
}
export function addXp(state, xp, month = monthKey()) {
  const t = trackStatus(state, month);
  return { ...state, track: { month, xp: t.xp + xp, claimed: t.claimed } };
}

// ── Reducer ──────────────────────────────────────────────────────────────────
const pay = (state, reward) => ({ ...state, coins: state.coins + (reward?.coins || 0), unopened: reward?.pack ? [...state.unopened, reward.pack] : state.unopened });
const bump = (state, type, n = 1) => (state.daily && n ? { ...state, daily: { ...state.daily, list: state.daily.list.map((o) => (o.type === type && !o.claimed ? { ...o, progress: Math.min(o.target, o.progress + n) } : o)) } } : state);

export function modesReducer(state, action) {
  if (!state?.created) return state;
  switch (action.type) {
    case "CUP_START": {
      if (cupNext(state.cup?.run)) return state;
      const { cost } = cupEntry(state, action.day);
      if (state.coins < cost) return state;
      return { ...state, coins: state.coins - cost, cup: { ...state.cup, day: action.day, played: (state.cup?.played || 0) + 1, run: makeCup(state.division, action.seed) } };
    }
    case "CUP_RESULT": {
      const run = state.cup?.run, tie = cupNext(run);
      if (!tie) return state;
      const after = cupAfter(run, action), through = after.won || !after.out;
      let next = through ? pay(state, cupReward(tie.round, run.division)) : state;
      const best = Math.max(state.cup.best || 0, tie.round + (through ? 1 : 0));
      const cup = { ...state.cup, run: after, best, titles: (state.cup.titles || 0) + (after.won ? 1 : 0) };
      if (after.won) cup.log = [{ division: run.division, opponent: tie.team.name, gf: action.gf, ga: action.ga, at: action.at || Date.now() }, ...(state.cup.log || [])].slice(0, 20);
      next = bump(bump({ ...next, cup }, "matches"), "goals", action.gf);
      if (action.ga === 0) next = bump(next, "cleansheets");
      next = evoAfterMatch(next, { ...action, won: through, xi: state.squad?.xi });
      return myPlayerAfterRivals(next, { goals: action.goals, appeared: action.appeared, xi: state.squad?.xi, motm: action.motm });
    }
    case "DRAFT_START": {
      const old = state.draft?.run;
      if (old && !old.over) return state;
      const { cost } = draftEntry(state, action.day);
      if (state.coins < cost) return state;
      return { ...state, coins: state.coins - cost, draft: { ...state.draft, day: action.day, played: (state.draft?.played || 0) + 1, run: { seed: action.seed >>> 0, formation: null, step: 0, picks: {}, wins: 0, over: false } } };
    }
    case "DRAFT_FORMATION": {
      const run = state.draft?.run;
      if (!run || run.over || run.formation || !draftFormations(run.seed).includes(action.formation)) return state;
      return { ...state, draft: { ...state.draft, run: { ...run, formation: action.formation } } };
    }
    case "DRAFT_PICK": {
      const run = state.draft?.run;
      if (!run?.formation || run.over || run.step >= 11 || !action.card) return state;
      const slot = draftOrder(run.formation, run.seed)[run.step];
      return { ...state, draft: { ...state.draft, run: { ...run, picks: { ...run.picks, [slot]: action.card }, step: run.step + 1 } } };
    }
    case "DRAFT_RESULT": {
      const run = state.draft?.run;
      if (!draftNext(run)) return state;
      const won = action.pens ? action.pens.me > action.pens.opp : action.gf > action.ga, wins = run.wins + (won ? 1 : 0), over = !won || wins >= DRAFT_ROUNDS.length;
      let next = over ? pay(state, DRAFT_REWARDS[wins]) : state;
      const draft = { ...state.draft, run: { ...run, wins, over }, best: Math.max(state.draft.best || 0, wins), titles: (state.draft.titles || 0) + (wins >= DRAFT_ROUNDS.length ? 1 : 0) };
      next = bump(bump({ ...next, draft }, "matches"), "goals", action.gf);
      return action.ga === 0 ? bump(next, "cleansheets") : next;
    }
    case "DRAFT_END": {
      // Walk away: whatever the wins so far are worth
      const run = state.draft?.run;
      if (!run || run.over || run.step < 11) return state;
      return { ...pay(state, DRAFT_REWARDS[run.wins]), draft: { ...state.draft, run: { ...run, over: true } } };
    }
    case "PENS_START": {
      const st = pensStatus(state, action.day);
      // One that was started and left counts as lost
      const left = state.pens?.open ? { streak: 0 } : null;
      if (!st.left) return left ? { ...state, pens: { ...state.pens, ...left, open: false } } : state;
      return { ...state, pens: { ...state.pens, ...left, day: action.day, used: st.used + 1, open: true, played: st.played + 1 } };
    }
    case "PENS_RESULT": {
      if (!state.pens?.open) return state;
      const streak = action.win ? (state.pens.streak || 0) + 1 : 0;
      const next = action.win ? pay(state, pensReward(streak, state.division)) : state;
      return { ...next, pens: { ...state.pens, open: false, streak, best: Math.max(state.pens.best || 0, streak), won: (state.pens.won || 0) + (action.win ? 1 : 0) } };
    }
    case "EVO_START": {
      const evo = EVO_BY_ID[action.id], card = state.cards[action.uid];
      if (evoProblem(state, evo, card) || state.coins < evo.cost) return state;
      return { ...state, coins: state.coins - evo.cost, evo: { ...state.evo, active: [...(state.evo?.active || []).filter((a) => state.cards[a.uid]), { id: evo.id, uid: card.uid, progress: {}, at: action.at || Date.now() }] } };
    }
    case "EVO_CLAIM": {
      const a = (state.evo?.active || []).find((x) => x.uid === action.uid), card = a && state.cards[a.uid];
      if (!card || !evoDone(a)) return state;
      return { ...state, cards: { ...state.cards, [card.uid]: evolveCard(card, EVO_BY_ID[a.id]) }, evo: { ...state.evo, active: state.evo.active.filter((x) => x !== a), done: (state.evo.done || 0) + 1 } };
    }
    case "EVO_CANCEL":
      return state.evo?.active?.some((x) => x.uid === action.uid) ? { ...state, evo: { ...state.evo, active: state.evo.active.filter((x) => x.uid !== action.uid) } } : state;
    case "TRACK_CLAIM": {
      const t = trackStatus(state, action.month);
      const levels = action.level ? t.ready.filter((l) => l === action.level) : t.ready;
      if (!levels.length) return state;
      let next = state;
      levels.forEach((l) => (next = pay(next, trackReward(l))));
      return { ...next, track: { month: t.month, xp: t.xp, claimed: [...t.claimed, ...levels] } };
    }
    default:
      return state;
  }
}

export const cupSeed = (state, day) => hashStr(`${day}|cup|${state?.cup?.played || 0}|${state?.stats?.packs || 0}`);
