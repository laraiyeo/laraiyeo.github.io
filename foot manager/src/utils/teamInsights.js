/**
 * teamInsights.js — derived squad data for the Team Management screen.
 *
 * Pure functions over plain player / team objects (no React), so the node
 * tests can check them:
 *   • squadOverview     average OVR / best XI / age / value / wage bill, each
 *                       ranked against the league;
 *   • depthChart        who covers each position (from the player's listed
 *                       positions), with gaps and thin spots flagged;
 *   • ageProfile        players per age band;
 *   • contractTimeline  who runs out this season, next season and later;
 *   • wageStructure     top earners, share of the bill, league context;
 *   • moraleBreakdown   happy / unhappy players and transfer requests;
 *   • formFitness       recent match ratings, condition, injuries, bans;
 *   • registration      domestic / foreign / academy graduates / under-21s.
 */
import { moraleLabel } from "./dynamics";
import { conditionLabel } from "./fitness";
import { isAcademyGraduate } from "./academyInsights";
import { sortBy } from "./sorting";

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const mean = (a, f) => (a.length ? sum(a, f) / a.length : 0);
const r1 = (v) => Math.round(v * 10) / 10;
const byOvr = (a, b) => num(b.overall) - num(a.overall);
const sid = (v) => String(v);

/** Players the club can actually use (not away on loan at another club). */
export function activePlayers(team) {
  return (team?.players || []).filter((p) => p && !p.loanedOut);
}

// ── Squad overview ──────────────────────────────────────────────────────────

/** Headline numbers for one squad. */
export function squadMetrics(players = []) {
  const ps = players.filter(Boolean);
  const best = [...ps].sort(byOvr).slice(0, 11);
  return {
    count: ps.length,
    avgOvr: r1(mean(ps, (p) => num(p.overall))),
    top11: r1(mean(best, (p) => num(p.overall))),
    avgAge: r1(mean(ps, (p) => num(p.age, 25))),
    value: sum(ps, (p) => num(p.value)),
    wageBill: sum(ps, (p) => num(p.wage)),
  };
}

/** 1-based rank of `mine` in `values`; `lowFirst` ranks the smallest first. */
export function rankOf(mine, values, lowFirst = false) {
  return 1 + values.filter((v) => (lowFirst ? v < mine : v > mine)).length;
}

/**
 * The squad's numbers ranked against the league.
 * @param team         the manager's team
 * @param leagueTeams  every team in the league (the manager's included or not)
 * @returns { ...squadMetrics, rank: { avgOvr, top11, avgAge, value, wageBill },
 *            leagueAvg: {...same keys}, leagueSize }
 */
export function squadOverview(team, leagueTeams = []) {
  const mine = squadMetrics(activePlayers(team));
  const others = (leagueTeams || []).filter((t) => t && !t.guest && sid(t.id) !== sid(team?.id));
  const all = [mine, ...others.map((t) => squadMetrics(t.players || []))];
  const keys = ["avgOvr", "top11", "avgAge", "value", "wageBill"];
  const rank = {};
  const leagueAvg = {};
  keys.forEach((k) => {
    const vals = all.map((m) => m[k]);
    rank[k] = rankOf(mine[k], vals, k === "avgAge"); // 1 = youngest
    leagueAvg[k] = r1(mean(vals, (v) => v));
  });
  return { ...mine, rank, leagueAvg, leagueSize: all.length };
}

// ── Depth chart ─────────────────────────────────────────────────────────────

/**
 * Position slots of the depth chart. `codes` are the detailed positions that
 * cover the slot; `need` is how many cover players a squad wants there.
 */
export const DEPTH_SLOTS = [
  { key: "GK", label: "Goalkeeper", group: "GK", codes: ["GK"], need: 2 },
  { key: "RB", label: "Right back", group: "DEF", codes: ["RB", "RWB"], need: 2 },
  { key: "CB", label: "Centre back", group: "DEF", codes: ["CB", "LCB", "RCB"], need: 4 },
  { key: "LB", label: "Left back", group: "DEF", codes: ["LB", "LWB"], need: 2 },
  { key: "DM", label: "Defensive mid", group: "MID", codes: ["CDM", "LDM", "RDM"], need: 2 },
  { key: "CM", label: "Central mid", group: "MID", codes: ["CM", "LCM", "RCM"], need: 3 },
  { key: "AM", label: "Attacking mid", group: "MID", codes: ["CAM", "LAM", "RAM"], need: 2 },
  { key: "RW", label: "Right wing", group: "FWD", codes: ["RW", "RM", "RF"], need: 2 },
  { key: "LW", label: "Left wing", group: "FWD", codes: ["LW", "LM", "LF"], need: 2 },
  { key: "ST", label: "Striker", group: "FWD", codes: ["ST", "CF", "LS", "RS"], need: 3 },
];

const BROAD_DEFAULT = { GK: "GK", DEF: "CB", MID: "CM", FWD: "ST" };

/** A player's listed positions, natural position first (e.g. ["CB","LB"]). */
export function playerPositions(p) {
  const raw = String(p?.originalPositions || "")
    .split(/[,/]/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean)
    .map((x) => BROAD_DEFAULT[x] || x);
  const list = [...new Set(raw)];
  if (!list.length) list.push(BROAD_DEFAULT[p?.position] || "CM");
  return list;
}

/** Depth-chart slot key for a detailed position code (or null). */
export function slotForCode(code) {
  const s = DEPTH_SLOTS.find((x) => x.codes.includes(code));
  return s ? s.key : null;
}

const unavailable = (p) => num(p.injured) > 0 || num(p.suspended) > 0;

/**
 * Who covers each slot.
 * @returns { slots: [{ key, label, group, need, players: [{ player, natural,
 *            rating, out }], best, natural, available, status: "gap"|"thin"|"ok" }],
 *            gaps: [key], thin: [key] }
 * rating: the player's rating in that position when the game has one,
 * otherwise his overall (a little less away from his natural position).
 */
export function depthChart(players = []) {
  const slots = DEPTH_SLOTS.map((s) => ({ ...s, players: [] }));
  const at = Object.fromEntries(slots.map((s) => [s.key, s]));
  players.filter(Boolean).forEach((p) => {
    const pos = playerPositions(p);
    const seen = new Set();
    pos.forEach((code, i) => {
      const key = slotForCode(code);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const slot = at[key];
      const pr = slot.codes.map((c) => num(p.positionRatings?.[c])).filter((v) => v > 0);
      const natural = i === 0;
      const rating = pr.length ? Math.max(...pr) : Math.max(1, num(p.overall) - (natural ? 0 : 3));
      slot.players.push({ player: p, natural, rating, out: unavailable(p) });
    });
  });
  slots.forEach((s) => {
    s.players.sort((a, b) => b.rating - a.rating || Number(b.natural) - Number(a.natural));
    s.best = s.players[0]?.rating || 0;
    s.natural = s.players.filter((x) => x.natural).length;
    s.available = s.players.filter((x) => !x.out).length;
    s.status = !s.players.length ? "gap" : s.players.length < s.need || !s.natural || !s.available ? "thin" : "ok";
  });
  const filled = slots.filter((s) => s.players.length);
  return {
    slots,
    // The covered slot whose first choice is rated lowest: where an upgrade helps most
    weakest: filled.length ? filled.reduce((w, s) => (s.best < w.best ? s : w)).key : null,
    gaps: slots.filter((s) => s.status === "gap").map((s) => s.key),
    thin: slots.filter((s) => s.status === "thin").map((s) => s.key),
  };
}

// ── Age profile ─────────────────────────────────────────────────────────────

export const AGE_BANDS = [
  { key: "u21", label: "≤20", lo: 0, hi: 20 },
  { key: "21", label: "21-23", lo: 21, hi: 23 },
  { key: "24", label: "24-26", lo: 24, hi: 26 },
  { key: "27", label: "27-29", lo: 27, hi: 29 },
  { key: "30", label: "30-32", lo: 30, hi: 32 },
  { key: "33", label: "33+", lo: 33, hi: 99 },
];

/**
 * @returns { bands: [{ key, label, count, avgOvr }], max, avgAge,
 *            phases: { developing (≤23), peak (24-29), veteran (30+) } }
 */
export function ageProfile(players = []) {
  const ps = players.filter(Boolean);
  const bands = AGE_BANDS.map((b) => {
    const inBand = ps.filter((p) => num(p.age, 25) >= b.lo && num(p.age, 25) <= b.hi);
    return { key: b.key, label: b.label, count: inBand.length, avgOvr: inBand.length ? Math.round(mean(inBand, (p) => num(p.overall))) : 0 };
  });
  const age = (p) => num(p.age, 25);
  return {
    bands,
    max: Math.max(1, ...bands.map((b) => b.count)),
    avgAge: r1(mean(ps, age)),
    phases: {
      developing: ps.filter((p) => age(p) <= 23).length,
      peak: ps.filter((p) => age(p) >= 24 && age(p) <= 29).length,
      veteran: ps.filter((p) => age(p) >= 30).length,
    },
  };
}

// ── Contracts ───────────────────────────────────────────────────────────────

/**
 * Contract expiry timeline (contract = seasons left, the current one included;
 * 0 on old saves means it is running out now). Borrowed players are left out.
 * @returns { buckets: [{ key, label, endSeason, players, wages, value, key }],
 *            expiringKey: players among the best 11 whose deals end this season }
 */
export function contractTimeline(players = [], season = 1) {
  const own = players.filter((p) => p && !p.isLoan);
  const years = (p) => Math.max(1, Math.round(num(p.contract, 1)));
  const defs = [
    { key: "now", label: "This season", test: (y) => y <= 1, end: season },
    { key: "next", label: "Next season", test: (y) => y === 2, end: season + 1 },
    { key: "y3", label: "In 3 seasons", test: (y) => y === 3, end: season + 2 },
    { key: "later", label: "4+ seasons", test: (y) => y >= 4, end: null },
  ];
  const buckets = defs.map((d) => {
    const ps = own.filter((p) => d.test(years(p))).sort(byOvr);
    return { key: d.key, label: d.label, endSeason: d.end, players: ps, wages: sum(ps, (p) => num(p.wage)), value: sum(ps, (p) => num(p.value)) };
  });
  const best = new Set([...own].sort(byOvr).slice(0, 11).map((p) => sid(p.id)));
  return { buckets, expiringKey: buckets[0].players.filter((p) => best.has(sid(p.id))), total: own.length };
}

// ── Wages ───────────────────────────────────────────────────────────────────

/**
 * @returns { bill, avgWage, medianWage, top5Share (0..1), earners: [{ player,
 *            wage, share }], overpaid: [player], leagueAvgBill, rank, leagueSize }
 * overpaid: in the top quarter of earners but below the squad's median OVR.
 */
export function wageStructure(players = [], leagueTeams = [], teamId = null) {
  const ps = players.filter(Boolean);
  const bill = sum(ps, (p) => num(p.wage));
  const sorted = [...ps].sort((a, b) => num(b.wage) - num(a.wage));
  const wages = sorted.map((p) => num(p.wage));
  const mid = Math.floor(wages.length / 2);
  const medianWage = wages.length ? (wages.length % 2 ? wages[mid] : (wages[mid - 1] + wages[mid]) / 2) : 0;
  const ovrs = ps.map((p) => num(p.overall)).sort((a, b) => a - b);
  const medOvr = ovrs.length ? ovrs[Math.floor(ovrs.length / 2)] : 0;
  const topQ = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 4)));
  const others = (leagueTeams || []).filter((t) => t && !t.guest && sid(t.id) !== sid(teamId));
  const bills = [bill, ...others.map((t) => sum(t.players || [], (p) => num(p.wage)))];
  return {
    bill,
    avgWage: ps.length ? Math.round(bill / ps.length) : 0,
    medianWage: Math.round(medianWage),
    top5Share: bill ? sum(sorted.slice(0, 5), (p) => num(p.wage)) / bill : 0,
    earners: sorted.map((p) => ({ player: p, wage: num(p.wage), share: bill ? num(p.wage) / bill : 0 })),
    overpaid: ps.length >= 4 ? topQ.filter((p) => num(p.overall) < medOvr) : [],
    leagueAvgBill: Math.round(mean(bills, (v) => v)),
    rank: rankOf(bill, bills),
    leagueSize: bills.length,
  };
}

// ── Morale ──────────────────────────────────────────────────────────────────

const MORALE_STEPS = [90, 75, 60, 45, 30, 0];

/**
 * @returns { avg, label, color, buckets: [{ label, color, count }],
 *            unhappy: [player] (morale < 45, worst first), requests: [player] }
 */
export function moraleBreakdown(players = [], dynamics = null) {
  const ps = players.filter(Boolean);
  const m = (p) => num(p.morale, 75);
  const buckets = MORALE_STEPS.map((lo, i) => {
    const hi = i === 0 ? 101 : MORALE_STEPS[i - 1];
    const ml = moraleLabel(lo);
    return { label: ml.label, color: ml.color, count: ps.filter((p) => m(p) >= lo && m(p) < hi).length };
  });
  const avg = Math.round(mean(ps, m));
  const req = new Set((dynamics?.requests || []).map(sid));
  return {
    avg,
    ...moraleLabel(avg),
    buckets,
    unhappy: ps.filter((p) => m(p) < 45).sort((a, b) => m(a) - m(b)),
    requests: ps.filter((p) => req.has(sid(p.id))),
  };
}

// ── Form & fitness ──────────────────────────────────────────────────────────

/** A player's last `n` match ratings this season, oldest first. */
export function recentRatings(p, season, n = 5) {
  const log = p?.statistics?.[season]?.matches || [];
  return log.filter((e) => e && e.statType === "match_rating" && num(e.rating) > 0).slice(-n).map((e) => num(e.rating));
}

export const IN_FORM_AT = 6.8;
export const OUT_OF_FORM_BELOW = 6.5;

/**
 * @returns { inForm, outOfForm: [{ player, avg, ratings }], injured, suspended,
 *            condition: [{ label, color, count }], avgFitness, rated }
 */
export function formFitness(players = [], season = 1) {
  const ps = players.filter(Boolean);
  const rated = ps
    .map((p) => {
      const ratings = recentRatings(p, season);
      return { player: p, ratings, avg: ratings.length ? r1(mean(ratings, (v) => v)) : 0 };
    })
    .filter((x) => x.ratings.length >= 2);
  const byAvg = [...rated].sort((a, b) => b.avg - a.avg);
  // In form: the best recent averages from 6.8 up; struggling: the worst below 6.5
  const inForm = byAvg.filter((x) => x.avg >= IN_FORM_AT).slice(0, 3);
  const outOfForm = byAvg.filter((x) => x.avg < OUT_OF_FORM_BELOW).reverse().slice(0, 3);
  const order = ["Fresh", "Match fit", "Tired", "Jaded", "Exhausted"];
  const cond = {};
  ps.forEach((p) => {
    const c = conditionLabel(p);
    cond[c.label] = cond[c.label] || { label: c.label, color: c.color, count: 0 };
    cond[c.label].count++;
  });
  return {
    inForm,
    outOfForm,
    injured: ps.filter((p) => num(p.injured) > 0).sort((a, b) => num(b.injured) - num(a.injured)),
    suspended: ps.filter((p) => num(p.suspended) > 0),
    condition: order.filter((k) => cond[k]).map((k) => cond[k]),
    avgFitness: Math.round(mean(ps, (p) => num(p.fitness, 100))),
    rated: rated.length,
  };
}

// ── Registration ────────────────────────────────────────────────────────────

/**
 * @returns { domestic, foreign, unknown, nations: [{ name, count }] (top 6),
 *            nationCount, graduates, under21, loanees, country }
 */
export function registration(players = [], { country = "", clubId = null } = {}) {
  const ps = players.filter(Boolean);
  const c = String(country || "").trim().toLowerCase();
  const nat = (p) => String(p.nationality || "").trim();
  const counts = {};
  ps.forEach((p) => {
    const n = nat(p);
    if (n) counts[n] = (counts[n] || 0) + 1;
  });
  const nations = Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    country: country || "",
    domestic: c ? ps.filter((p) => nat(p).toLowerCase() === c).length : 0,
    foreign: c ? ps.filter((p) => nat(p) && nat(p).toLowerCase() !== c).length : 0,
    unknown: ps.filter((p) => !nat(p)).length,
    nations: nations.slice(0, 6),
    nationCount: nations.length,
    graduates: clubId != null ? ps.filter((p) => isAcademyGraduate(p, clubId)).length : 0,
    under21: ps.filter((p) => num(p.age, 25) <= 21).length,
    loanees: ps.filter((p) => p.isLoan).length,
  };
}

// ── Sorting for the Sell & Loan list ────────────────────────────────────────

const GROUP_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const byGroup = (a, b) => (GROUP_ORDER[a.position] ?? 9) - (GROUP_ORDER[b.position] ?? 9);
const byOvrThenGroup = (a, b) => num(b.overall) - num(a.overall) || byGroup(a, b);

// get/dir/then drive sortBy (utils/sorting.js): dir is the key's natural
// direction, `then` breaks ties the same way in either direction. cmp is the
// natural-direction comparator (kept for callers that still use it).
export const SQUAD_SORTS = {
  ovr: { label: "OVR", dir: "desc", get: (p) => num(p.overall), then: byGroup, cmp: (a, b) => num(b.overall) - num(a.overall) },
  age: { label: "Age", dir: "asc", get: (p) => num(p.age), then: byOvrThenGroup, cmp: (a, b) => num(a.age) - num(b.age) || num(b.overall) - num(a.overall) },
  value: { label: "Value", dir: "desc", get: (p) => num(p.value), then: byOvrThenGroup, cmp: (a, b) => num(b.value) - num(a.value) },
  wage: { label: "Wage", dir: "desc", get: (p) => num(p.wage), then: byOvrThenGroup, cmp: (a, b) => num(b.wage) - num(a.wage) },
  contract: { label: "Contract", dir: "asc", get: (p) => num(p.contract, 1), then: byOvrThenGroup, cmp: (a, b) => num(a.contract, 1) - num(b.contract, 1) || num(b.overall) - num(a.overall) },
};

/**
 * Filter by broad position ("ALL" for everyone) and sort by a SQUAD_SORTS
 * key; `dir` ("asc" | "desc") defaults to the key's natural direction.
 */
export function sortSquad(players = [], { sort = "ovr", group = "ALL", dir } = {}) {
  const key = SQUAD_SORTS[sort] ? sort : "ovr";
  const list = (players || []).filter((p) => p && (group === "ALL" || p.position === group));
  return sortBy(list, key, dir || SQUAD_SORTS[key].dir, SQUAD_SORTS);
}
