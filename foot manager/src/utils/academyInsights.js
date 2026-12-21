/**
 * academyInsights.js — derived data for the Youth Academy screen.
 *
 * Pure functions (no React) so the reducer and the node tests can use them:
 *   • potentialStars / prospectTier   a 0.5–5 star read of a kid's ceiling;
 *   • academyPotentialRange /         potential and pro potential as bands
 *     proPotentialRange               whose width depends on the Head of Youth;
 *   • devProgress / progressSeries    growth since joining, with a capped
 *                                     season-by-season history (ovrHistory);
 *   • positionMix / ageMix            the academy's shape, who must be
 *                                     promoted before he leaves;
 *   • nextIntake                      weeks until the summer intake;
 *   • academyGraduates                everyone promoted from this academy and
 *                                     where they are now;
 *   • headOfYouth                     the youth coach's card data.
 */
import { ACADEMY_LEAVE_AGE, academyCapacity } from "./academy";
import { getFacilityLevel, halfStars } from "./clubSystems";
import { getSeasonLength } from "./weekFlow";
import { sortBy } from "./sorting";
import { bandAround } from "./scouting";
import { staffMember } from "./staffRelativity";

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sid = (v) => String(v);

/** Season snapshots kept per academy player (oldest dropped first). */
export const OVR_HISTORY_CAP = 6;

/**
 * Add a season-end snapshot to an academy player's OVR history, capped.
 * Replaces an existing entry for the same season (so re-running is harmless).
 */
export function pushOvrHistory(history, season, overall, cap = OVR_HISTORY_CAP) {
  const list = (Array.isArray(history) ? history : []).filter((h) => h && h.season !== season);
  list.push({ season, overall: Math.round(num(overall)) });
  return list.slice(-cap);
}

// ── Potential ───────────────────────────────────────────────────────────────

/** The best a prospect could become as a pro (proPotential, else academy + 7). */
export function ceilingOf(p) {
  if (num(p?.proPotential) > 0) return num(p.proPotential);
  return num(p?.academyPotential ?? p?.potential, 60) + 7;
}

// ── What the club can see of a kid's potential ──────────────────────────────
//
// Potential and pro potential are bands whose width comes from the Head of
// Youth's stars (½-step interpolation; no Head of Youth = widest):
//
//   Head of Youth   none  1★  2★  3★  4★  5★
//   Potential        16   14  11   8   5   2
//   Pro potential    20   18  14  10   7   3
//
// Bands are seeded from the kid's id (stable), always contain the true
// figure, and sit off-centre by a per-kid amount. Pass `hoy` = undefined to
// any of these for the exact figures (legacy callers, tests).

export const ACADEMY_POT_WIDTH = [16, 14, 11, 8, 5, 2];
export const ACADEMY_PRO_WIDTH = [20, 18, 14, 10, 7, 3];

const interp = (table, x) => {
  const i = clamp(num(x), 0, table.length - 1);
  const a = Math.floor(i);
  const b = Math.min(table.length - 1, a + 1);
  return table[a] + (table[b] - table[a]) * (i - a);
};

/** The Head of Youth's stars (½–5), 0 when the job is empty. */
export function youthEyeStars(state) {
  const m = staffMember(state, "youthCoach");
  if (!m || !m.rating) return 0;
  return clamp(halfStars(m.rating), 0.5, 5);
}

/** Band widths for a Head of Youth level: { potential, pro } (0 = exact when hoy is undefined). */
export function academyWidths(hoy) {
  if (hoy === undefined || hoy === null) return { potential: 0, pro: 0 };
  return { potential: Math.round(interp(ACADEMY_POT_WIDTH, hoy)), pro: Math.round(interp(ACADEMY_PRO_WIDTH, hoy)) };
}

const kidSeed = (p, k) => `${p?.id ?? p?.name ?? "kid"}|${k}`;
const academyPotOf = (p) => num(p?.academyPotential ?? p?.potential, 60);

/** The academy potential as the club sees it: { lo, hi, mid, width, exact, label }. */
export function academyPotentialRange(p, hoy) {
  return bandAround(academyPotOf(p), academyWidths(hoy).potential, kidSeed(p, "acadPot"));
}

/** Pro potential as the club sees it, or null for a kid without one. */
export function proPotentialRange(p, hoy) {
  if (!(num(p?.proPotential) > 0)) return null;
  return bandAround(num(p.proPotential), academyWidths(hoy).pro, kidSeed(p, "proPot"));
}

/** The ceiling (pro potential, else academy + 7) as a band. */
export function ceilingRange(p, hoy) {
  const pro = proPotentialRange(p, hoy);
  if (pro) return pro;
  const a = academyPotentialRange(p, hoy);
  return { ...a, lo: a.lo + 7, hi: a.hi + 7, mid: a.mid + 7, label: a.exact ? String(a.lo + 7) : `${a.lo + 7}–${a.hi + 7}` };
}

/**
 * 0.5–5 stars from the pro ceiling: 50 → ½★, 70 → 2½★, 90+ → 5★. With `hoy`
 * (Head of Youth stars, 0 = none) the stars come from the midpoint of the
 * ceiling band the club can see.
 */
export function potentialStars(p, hoy) {
  const c = hoy === undefined || hoy === null ? ceilingOf(p) : ceilingRange(p, hoy).mid;
  return clamp(Math.round(((c - 50) / 40) * 10) / 2, 0.5, 5);
}

export function prospectTier(p, hoy) {
  const s = potentialStars(p, hoy);
  if (s >= 4.5) return { key: "wonderkid", label: "Wonderkid" };
  if (s >= 3.5) return { key: "top", label: "Top prospect" };
  if (s >= 2.5) return { key: "good", label: "Good prospect" };
  if (s >= 1.5) return { key: "squad", label: "Squad player" };
  return { key: "long", label: "Long shot" };
}

// ── Development ─────────────────────────────────────────────────────────────

/**
 * @param shownPotential  the potential the club can see (a band midpoint);
 *                        defaults to the true academy potential
 * @returns { start, now, potential, gain, remaining, filled (0..1 of the way
 *            from start to potential), seasons (in the academy, or null),
 *            recent (OVR gained over the last 8 weekly points) }
 */
export function devProgress(p, season = 1, shownPotential) {
  const now = num(p?.overall);
  const start = num(p?.academyStartStats?.overall ?? p?.ovrHistory?.[0]?.overall ?? p?.seasonProgress?.[0]?.overall, now);
  const potential = Math.max(now, Math.round(num(shownPotential ?? p?.academyPotential ?? p?.potential, now)));
  const span = potential - start;
  const prog = p?.seasonProgress || [];
  const tail = prog.slice(-8);
  return {
    start,
    now,
    potential,
    gain: now - start,
    remaining: Math.max(0, potential - now),
    filled: span > 0 ? clamp((now - start) / span, 0, 1) : 1,
    seasons: p?.joinedSeason != null ? Math.max(0, season - num(p.joinedSeason)) : null,
    recent: tail.length >= 2 ? num(tail[tail.length - 1].overall) - num(tail[0].overall) : 0,
  };
}

/** Keep the first and last points and spread the rest evenly, max `cap` points. */
export function thin(points, cap = 16) {
  if (points.length <= cap) return points;
  const out = [];
  for (let i = 0; i < cap; i++) out.push(points[Math.round((i * (points.length - 1)) / (cap - 1))]);
  return out;
}

/**
 * Growth line for a prospect: his OVR when he joined, each season's end
 * (ovrHistory), then this season's weeks — at most `cap` points.
 * @returns [{ label, value }]
 */
export function progressSeries(p, cap = 16) {
  if (!p) return [];
  const pts = [];
  const start = p.academyStartStats?.overall;
  if (start != null) pts.push({ label: p.joinedSeason != null ? `S${p.joinedSeason}` : "Join", value: num(start) });
  (p.ovrHistory || []).forEach((h) => pts.push({ label: `S${h.season}`, value: num(h.overall) }));
  const weeks = (p.seasonProgress || []).map((w) => ({ label: `W${w.week}`, value: num(w.overall) }));
  pts.push(...thin(weeks, Math.max(2, cap - pts.length)));
  if (!weeks.length) pts.push({ label: "Now", value: num(p.overall) });
  return thin(pts, cap);
}

/**
 * A youth's academy career, one point per season: "Start" (his OVR when he
 * joined), "S1", "S2", … (each season's closing OVR) and "Current" (today).
 * Capped at `cap` points (the oldest seasons thinned, Start and Current kept).
 */
export function careerSeries(p, cap = 12) {
  if (!p) return [];
  const pts = [];
  const start = p.academyStartStats?.overall;
  pts.push({ label: "Start", value: num(start != null ? start : (p.ovrHistory || [])[0]?.overall ?? p.overall) });
  (p.ovrHistory || []).forEach((h) => pts.push({ label: `S${h.season}`, value: num(h.overall) }));
  pts.push({ label: "Current", value: num(p.overall) });
  if (pts.length <= cap) return pts;
  const mid = thin(pts.slice(1, -1), cap - 2);
  return [pts[0], ...mid, pts[pts.length - 1]];
}

// ── Shape of the academy ────────────────────────────────────────────────────

const IDEAL = { GK: 2, DEF: 5, MID: 5, FWD: 4 }; // per 16, as the intake pool

/**
 * @returns [{ pos, count, ideal, short }] — ideal scaled to the academy size,
 *          short = true when clearly under it (at least one fewer, rounded).
 */
export function positionMix(players = []) {
  const n = players.length;
  return Object.keys(IDEAL).map((pos) => {
    const count = players.filter((p) => p?.position === pos).length;
    const ideal = Math.round((IDEAL[pos] / 16) * n * 10) / 10;
    return { pos, count, ideal, short: n >= 4 && count <= Math.round(ideal) - 1 };
  });
}

/**
 * @returns { ages: [{ age, count }] 13..18, eligible (17+), leaving: players
 *            who will be too old at the next intake (promote or lose them) }
 */
export function ageMix(players = []) {
  const ages = [];
  for (let a = 13; a < ACADEMY_LEAVE_AGE; a++) ages.push({ age: a, count: players.filter((p) => num(p?.age) === a || (a === 13 && num(p?.age) < 13)).length });
  return {
    ages,
    max: Math.max(1, ...ages.map((x) => x.count)),
    eligible: players.filter((p) => num(p?.age) >= 17),
    leaving: players.filter((p) => num(p?.age) + 1 >= ACADEMY_LEAVE_AGE).sort((a, b) => num(b.overall) - num(a.overall)),
  };
}

// ── Facility & intake timing ────────────────────────────────────────────────

export function facilityInfo(state, count = 0) {
  const level = getFacilityLevel(state?.facilities, "youthAcademy") || 1;
  const capacity = academyCapacity(level);
  return { level, capacity, count, free: Math.max(0, capacity - count), fill: capacity ? clamp(count / capacity, 0, 1) : 0, maxLevel: level >= 10 };
}

/** When the next intake arrives: { weeksLeft, seasonLength, week, season, nextSeason } */
export function nextIntake(state) {
  const seasonLength = getSeasonLength(state || {});
  const week = num(state?.currentWeek, 1);
  return {
    seasonLength,
    week,
    season: num(state?.currentSeason, 1),
    nextSeason: num(state?.currentSeason, 1) + 1,
    weeksLeft: Math.max(0, seasonLength - week + 1),
    progress: seasonLength ? clamp((week - 1) / seasonLength, 0, 1) : 0,
  };
}

// ── Graduates ───────────────────────────────────────────────────────────────

/** The marker a promoted academy player carries. */
export function graduateTag(team, season, week, overall) {
  return { clubId: team?.id ?? null, clubName: team?.name || team?.displayName || "", season, week, overall: num(overall) };
}

/**
 * Did this player come through `clubId`'s academy? New graduates carry
 * `academyGraduate`; older saves are recognised by the academy start stats
 * plus a career that began at the club.
 */
export function isAcademyGraduate(p, clubId) {
  if (!p || clubId == null) return false;
  if (p.academyGraduate) return sid(p.academyGraduate.clubId) === sid(clubId);
  return !!p.academyStartStats && !p.isAcademy && sid(p.teamHistory?.[0]?.teamId) === sid(clubId);
}

const careerTotals = (p) => {
  let apps = 0;
  let goals = 0;
  Object.values(p?.statistics || {}).forEach((s) => {
    apps += num(s?.appearances);
    goals += num(s?.goals);
  });
  return { apps, goals };
};

/**
 * Everyone promoted from the club's academy, wherever they play now.
 * @returns [{ player, team, atClub, promotedSeason, promotedOvr, apps, goals }]
 *          newest graduates first
 */
export function academyGraduates(state, clubId = state?.playerTeam) {
  const out = [];
  const seen = new Set();
  (state?.teams || []).forEach((t) => {
    (t.players || []).forEach((p) => {
      if (!isAcademyGraduate(p, clubId) || seen.has(sid(p.id))) return;
      seen.add(sid(p.id));
      const g = p.academyGraduate || {};
      out.push({
        player: p,
        team: t,
        atClub: sid(t.id) === sid(clubId) && !p.loanedOut,
        promotedSeason: g.season ?? p.teamHistory?.[0]?.startSeason ?? null,
        promotedOvr: g.overall ?? null,
        ...careerTotals(p),
      });
    });
  });
  return out.sort((a, b) => num(b.promotedSeason) - num(a.promotedSeason) || num(b.player.overall) - num(a.player.overall));
}

// ── Head of Youth ───────────────────────────────────────────────────────────

/** Card data for the Head of Youth, or null when the job is empty. */
export function headOfYouth(state) {
  const m = staffMember(state, "youthCoach");
  if (!m) return null;
  return {
    name: m.name || "Head of Youth",
    rating: num(m.rating),
    stars: m.stars ?? halfStars(m.rating),
    development: m.sub?.development ?? null,
    trials: m.sub?.trials ?? null,
    contract: m.contract ?? null,
    wage: num(m.wage),
    age: m.age ?? null,
    character: m.character || null,
  };
}

// ── Prospect list ───────────────────────────────────────────────────────────

const growthOf = (p) => num(p.overall) - num(p.academyStartStats?.overall ?? p.overall);
const byOvr = (a, b) => num(b.overall) - num(a.overall);

// get/dir/then drive sortBy (utils/sorting.js); dir is the key's natural
// direction (age: oldest — nearest to promotion — first, as before).
export const PROSPECT_SORTS = {
  potential: { label: "Potential", dir: "desc", get: (p) => ceilingOf(p), then: byOvr, cmp: (a, b) => ceilingOf(b) - ceilingOf(a) || num(b.overall) - num(a.overall) },
  ovr: { label: "OVR", dir: "desc", get: (p) => num(p.overall), cmp: byOvr },
  age: { label: "Age", dir: "desc", get: (p) => num(p.age), then: byOvr, cmp: (a, b) => num(b.age) - num(a.age) || num(b.overall) - num(a.overall) },
  growth: { label: "Growth", dir: "desc", get: growthOf, cmp: (a, b) => growthOf(b) - growthOf(a) },
};

/**
 * filter: "ALL" | "GK" | "DEF" | "MID" | "FWD" | "READY" (17+) | "LOCKED"
 * dir: "asc" | "desc" (default: the sort key's natural direction)
 */
export function sortProspects(players = [], { sort = "potential", filter = "ALL", dir, hoy } = {}) {
  const keep = (p) =>
    filter === "ALL" ? true : filter === "READY" ? num(p.age) >= 17 : filter === "LOCKED" ? !!p.locked : p.position === filter;
  const key = PROSPECT_SORTS[sort] ? sort : "potential";
  // With a Head of Youth level (`hoy`, 0 = none), potential sorts by the midpoint
  // of the ceiling band the club can see, never the hidden figure
  const specs =
    hoy === undefined || hoy === null
      ? PROSPECT_SORTS
      : { ...PROSPECT_SORTS, potential: { ...PROSPECT_SORTS.potential, get: (p) => ceilingRange(p, hoy).mid } };
  return sortBy((players || []).filter((p) => p && keep(p)), key, dir || PROSPECT_SORTS[key].dir, specs);
}
