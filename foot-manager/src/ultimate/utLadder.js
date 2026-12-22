/**
 * utLadder.js — Ultimate Team 3v3 Ladder (pure logic).
 *
 * Pick 3 club cards and climb 7 rungs against tougher and tougher trios.
 * Every win pays that rung's reward straight away (banked), a loss ends the
 * run. 5 runs (attempts) a day; rungs already reached today pay only 25% on
 * later runs (and no pack) until the daily reset at midnight (same calendar
 * day key as the daily objectives / free pack).
 */
import { rng, cardRating, makeCard, divisionInfo, CLUB_NAMES } from "./utCore";
import { myPlayerAfterLadder } from "./utCareer";

export const LADDER_ATTEMPTS = 5;
export const LADDER_REPEAT_SHARE = 0.25;
export const LADDER_MINUTES = 10;

/** Rungs: opponent strength vs the division's typical rating, base coins, first-clear pack. */
export const LADDER_RUNGS = [
  { rung: 1, offset: 0, coins: 250, pack: null },
  { rung: 2, offset: 2, coins: 400, pack: null },
  { rung: 3, offset: 4, coins: 650, pack: null },
  { rung: 4, offset: 6, coins: 1000, pack: null },
  { rung: 5, offset: 8, coins: 1500, pack: "silver" },
  { rung: 6, offset: 11, coins: 2250, pack: null },
  { rung: 7, offset: 14, coins: 3500, pack: "gold" },
];
export const LADDER_TOP = LADDER_RUNGS.length;

const round50 = (v) => Math.round(v / 50) * 50;

/** Higher divisions pay more: Division 10 ×1.0 … Elite ×1.8. */
export const ladderDivisionMult = (division = 10) => 1 + (10 - Math.max(0, Math.min(10, division))) * 0.08;

/** Reward for winning `rung` when `best` is today's highest rung reached so far. */
export function ladderReward(rung, best = 0, division = 10) {
  const def = LADDER_RUNGS[rung - 1];
  if (!def) return { coins: 0, pack: null, repeat: false };
  const full = round50(def.coins * ladderDivisionMult(division));
  if (rung <= best) return { coins: Math.max(50, round50(full * LADDER_REPEAT_SHARE)), pack: null, repeat: true };
  return { coins: full, pack: def.pack, repeat: false };
}

/** Opponent trio rating for a rung. */
export function ladderOpponentRating(division, rung) {
  const def = LADDER_RUNGS[Math.max(0, Math.min(LADDER_TOP, rung) - 1)];
  return Math.max(48, Math.min(95, divisionInfo(division).ovr + def.offset));
}

const emptyTotals = () => ({ runs: 0, wins: 0, losses: 0, clears: 0, coins: 0, bestStreak: 0 });
const idleRun = () => ({ active: false, streak: 0 });

/**
 * Ladder state for `day` (todayKey()). A new day resets attempts and the
 * reduced-reward marks; a run still in progress carries over and counts as
 * the first attempt of the new day.
 */
export function ladderToday(ladder, day) {
  const l = ladder || {};
  const totals = { ...emptyTotals(), ...(l.totals || {}) };
  const run = l.run?.active ? l.run : idleRun();
  if (l.day === day) return { day, used: l.used || 0, best: l.best || 0, earned: l.earned || 0, run, totals, last: l.last || null, log: l.log || [] };
  return { day, used: run.active ? 1 : 0, best: 0, earned: 0, run, totals, last: l.last || null, log: l.log || [] };
}

/** Summary for the UI. */
export function ladderStatus(ladder, day) {
  const L = ladderToday(ladder, day);
  const left = Math.max(0, LADDER_ATTEMPTS - L.used);
  return { ...L, left, canPlay: L.run.active || left > 0, nextRung: L.run.active ? L.run.streak + 1 : 1 };
}

// ── Sim ─────────────────────────────────────────────────────────────────────
const GROUP = (c) => (c?.pos === "GK" ? "DEF" : c?.pos || "MID");

/** Average rating of three cards + up to +2 for covering defence, midfield and attack. */
export function trioStrength(cards) {
  const list = (cards || []).filter(Boolean);
  if (!list.length) return 40;
  const sum = list.reduce((s, c) => s + cardRating(c), 0) + (3 - Math.min(3, list.length)) * 40;
  const balance = new Set(list.map(GROUP)).size - 1;
  return sum / 3 + balance;
}

function poisson(lambda, r) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 10);
  return k - 1;
}

function weighted(items, weight, r) {
  const ws = items.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return items[0] || null;
  let x = r() * total;
  for (let i = 0; i < items.length; i++) {
    x -= ws[i];
    if (x <= 0) return items[i];
  }
  return items[items.length - 1];
}

const SCORE_W = { FWD: 1.6, MID: 1, DEF: 0.45, GK: 0.08 };
const ASSIST_W = { MID: 1.4, FWD: 1, DEF: 0.6, GK: 0.25 };

function makeGoal(side, mine, minute, r, golden = false) {
  const list = side.filter(Boolean);
  const scorer = weighted(list, (c) => Math.pow(Math.max(20, c.sho || 40), 1.5) * (SCORE_W[c.pos] || 1), r);
  const others = list.filter((c) => c !== scorer);
  const assister = others.length && r() < 0.72 ? weighted(others, (c) => Math.max(20, c.pas || 40) * (ASSIST_W[c.pos] || 1), r) : null;
  return { minute, mine, golden, player: scorer?.name || "?", uid: scorer?.uid || null, assist: assister?.name || null, assistUid: assister?.uid || null };
}

/**
 * Ten-minute 3v3: Poisson goals from the strength gap, then a golden goal if
 * level (weighted by strength) so every game has a winner.
 */
export function simulate3v3(mine, theirs, seed = Date.now()) {
  const r = rng(seed >>> 0);
  const a = trioStrength(mine);
  const b = trioStrength(theirs);
  const diff = a - b;
  const la = Math.max(0.35, Math.min(6, 2.1 * Math.exp(diff * 0.055)));
  const lb = Math.max(0.35, Math.min(6, 2.1 * Math.exp(-diff * 0.055)));
  const gf = poisson(la, r);
  const ga = poisson(lb, r);
  const goals = [];
  for (let i = 0; i < gf; i++) goals.push(makeGoal(mine, true, 1 + Math.floor(r() * LADDER_MINUTES), r));
  for (let i = 0; i < ga; i++) goals.push(makeGoal(theirs, false, 1 + Math.floor(r() * LADDER_MINUTES), r));
  goals.sort((x, y) => x.minute - y.minute);
  let hg = gf;
  let ag = ga;
  if (gf === ga) {
    const pWin = 1 / (1 + Math.exp(-diff * 0.09));
    const mineWins = r() < pWin;
    goals.push(makeGoal(mineWins ? mine : theirs, mineWins, LADDER_MINUTES + 1 + Math.floor(r() * 3), r, true));
    if (mineWins) hg++;
    else ag++;
  }
  return { gf: hg, ga: ag, win: hg > ag, goals, strength: [Math.round(a * 10) / 10, Math.round(b * 10) / 10], golden: gf === ga };
}

/** Share of `n` simulated games the trio wins (deterministic seeds). */
export function ladderWinChance(mine, theirs, n = 300) {
  let w = 0;
  for (let i = 0; i < n; i++) if (simulate3v3(mine, theirs, (i * 2654435761 + 97) >>> 0).win) w++;
  return w / n;
}

// ── Memoised lookups for the Ladder view ─────────────────────────────────────
// The Modes tab remounts the Ladder on every visit. The preview opponent (a
// few scans of the ~18k-row pool) and the win chance (160 sims) only change
// when the rung / trio change, so they are cached here instead of being
// recomputed on every mount.
const oppMemo = new WeakMap();
const chanceMemo = new Map();
const MEMO_MAX = 64;
const remember = (map, key, make) => {
  if (map.has(key)) return map.get(key);
  if (map.size >= MEMO_MAX) map.delete(map.keys().next().value);
  const v = make();
  map.set(key, v);
  return v;
};

/** makeLadderOpponent, cached per pool / rating / seed (same object back each time). */
export function ladderOpponentCached(pool, rating, seed) {
  if (!pool) return null;
  let m = oppMemo.get(pool);
  if (!m) oppMemo.set(pool, (m = new Map()));
  return remember(m, `${rating}|${seed >>> 0}`, () => makeLadderOpponent(pool, rating, seed));
}

/** ladderWinChance, cached by both trios (uid, rating, position) and the sample size. */
export function ladderWinChanceCached(mine, theirs, n = 300) {
  const sig = (list) => (list || []).map((c) => `${c?.uid}:${cardRating(c)}:${c?.pos}`).join(",");
  return remember(chanceMemo, `${sig(mine)}|${sig(theirs)}|${n}`, () => ladderWinChance(mine, theirs, n));
}

/** Best defender + midfielder + forward (falls back to the best remaining cards). */
export function autoTrio(cards) {
  const list = Object.values(cards || {})
    .filter(Boolean)
    .sort((a, b) => cardRating(b) - cardRating(a));
  const pick = [];
  for (const g of ["DEF", "MID", "FWD"]) {
    const c = list.find((x) => x.pos === g && !pick.includes(x.uid));
    if (c) pick.push(c.uid);
  }
  for (const c of list) {
    if (pick.length >= 3) break;
    if (!pick.includes(c.uid) && c.pos !== "GK") pick.push(c.uid);
  }
  for (const c of list) {
    if (pick.length >= 3) break;
    if (!pick.includes(c.uid)) pick.push(c.uid);
  }
  return pick.slice(0, 3);
}

const hashStr = (s) => String(s || "").split("").reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 2166136261);

/** Stable seed for the next opponent (same preview until that rung is played). */
export function ladderOpponentSeed(status) {
  const attempt = status.run.active ? status.used : status.used + 1;
  return hashStr(`${status.day}|${attempt}|${status.nextRung}`);
}

// ── Opponents ───────────────────────────────────────────────────────────────
const OPP_COLORS = ["#E63946", "#457B9D", "#2A9D8F", "#F4A261", "#8338EC", "#FF006E", "#3A86FF", "#FB5607", "#8AC926", "#FFBE0B"];

/** A defender, a midfielder and a forward around the rung's rating. */
export function makeLadderOpponent(pool, rating, seed = Date.now()) {
  const r = rng(seed >>> 0);
  const rows = pool?.rows || [];
  const used = new Set();
  const cards = ["DEF", "MID", "FWD"].map((group) => {
    let near = [];
    for (let w = 1; w <= 8 && !near.length; w++) near = rows.filter((x) => x.position === group && Math.abs((x.overall || 0) - rating) <= w && !used.has(x.player_id));
    if (!near.length) near = rows.filter((x) => !used.has(x.player_id));
    const row = near[Math.floor(r() * near.length)] || { player_id: `opp${group}`, overall: rating, position: group, short_name: "Rival" };
    used.add(row.player_id);
    return makeCard(row, {});
  });
  const name = `${CLUB_NAMES[Math.floor(r() * CLUB_NAMES.length)]} 3s`;
  return { name, color: OPP_COLORS[Math.floor(r() * OPP_COLORS.length)], cards, rating };
}

// ── Reducer ─────────────────────────────────────────────────────────────────
/**
 * LADDER_PLAY { day, trio, gf, ga, goals, opponent } — the match was simmed
 * in the UI; this banks it. Starting a run uses an attempt.
 * LADDER_END { day } — give up the current run (the attempt stays used).
 */
export function ladderReducer(state, action) {
  if (!state?.created) return state;
  switch (action.type) {
    case "LADDER_PLAY": {
      const day = action.day;
      let L = ladderToday(state.ladder, day);
      let run = L.run;
      let used = L.used;
      const totals = { ...L.totals };
      const trio = (action.trio || []).filter((u) => state.cards[u]);
      if (trio.length !== 3 || new Set(trio).size !== 3) return state;
      if (!run.active) {
        if (used >= LADDER_ATTEMPTS) return state;
        used++;
        totals.runs++;
        run = { active: true, streak: 0, startedAt: action.at || Date.now() };
      }
      const rung = run.streak + 1;
      if (rung > LADDER_TOP) return state;
      const win = action.gf > action.ga;
      let coins = state.coins;
      let unopened = state.unopened;
      let reward = null;
      let best = L.best;
      let earned = L.earned;
      if (win) {
        reward = ladderReward(rung, best, state.division);
        coins += reward.coins;
        earned += reward.coins;
        if (reward.pack) unopened = [...unopened, reward.pack];
        best = Math.max(best, rung);
        totals.wins++;
        totals.coins += reward.coins;
        totals.bestStreak = Math.max(totals.bestStreak, rung);
        if (rung >= LADDER_TOP) {
          totals.clears++;
          run = idleRun();
        } else run = { ...run, streak: rung, trio };
      } else {
        totals.losses++;
        run = idleRun();
      }
      const last = {
        rung,
        win,
        gf: action.gf,
        ga: action.ga,
        goals: (action.goals || []).slice(0, 20),
        opponent: action.opponent || null,
        trio,
        reward,
        cleared: win && rung >= LADDER_TOP,
        runOver: !run.active,
        at: action.at || Date.now(),
      };
      const logEntry = { rung, win, gf: action.gf, ga: action.ga, opponent: action.opponent?.name || "", coins: reward?.coins || 0, pack: reward?.pack || null, repeat: !!reward?.repeat, at: last.at };
      const ladder = { day, used, best, earned, run, totals, last, lastTrio: trio, log: [logEntry, ...L.log].slice(0, 20) };
      const next = { ...state, coins, unopened, ladder };
      return myPlayerAfterLadder(next, { trio, goals: action.goals });
    }
    case "LADDER_END": {
      const L = ladderToday(state.ladder, action.day);
      if (!L.run.active) return state;
      return { ...state, ladder: { ...state.ladder, ...L, run: idleRun(), last: L.last ? { ...L.last, runOver: true } : L.last } };
    }
    default:
      return state;
  }
}
