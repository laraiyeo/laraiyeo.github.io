/**
 * achievements.js — how far the player is with every achievement
 * (data/achievements.js), worked out from what the saves already keep.
 *
 * Every figure is for ONE career, or for the one Ultimate Team club: nothing
 * is added up over saves, so a save opened twice, copied or loaded from an
 * older week can't count twice. What the device keeps is the best each figure
 * has ever been: { mWins: 61, pGoals: 104, … }.
 *
 * A career with developer mode counts for nothing here, as with coins.
 * Pure: services/achievementLog.js keeps the figures and tells the stores.
 */
import { ACHIEVEMENTS } from "../data/achievements";
import { devOn } from "./developer";
import { managerSpells, managerTrophies } from "./managerCareer";
import { archiveOf, resultOf } from "./headToHead";
import { isTopContinental, longestRuns, topTitle } from "./coinRewards";
import { careerTotals } from "../playercareer/pcCore";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const safe = (fn) => {
  try {
    return fn() || {};
  } catch (e) {
    console.warn("Achievements:", e?.message || e);
    return {};
  }
};

/** A save that began as a player career: the season its manager started in (0: he always was one). */
function managerSince(state) {
  const played = Math.max(0, ...(state.pcLegends || []).map((l) => num(l?.season)));
  const job = state.jobStarted;
  // (in charge from the first weeks: that season is his; later, it was mostly the player's)
  return !played ? 0 : num(job?.season) === played && num(job?.week) <= 4 ? played : played + 1;
}

function managerFigures(state) {
  const from = managerSince(state), his = (season) => num(season) >= from;
  const games = archiveOf(state).list.filter((r) => r.k !== "F" && his(r.s));
  const trophies = managerTrophies(state).filter((t) => his(t.season));
  const seasons = (state.seasonHistory || []).filter((h) => h && his(h.season));
  // Stars, graduates, seats and season records: the coin book only notes what
  // happened under this manager, not what the club had when he came
  const book = {};
  (state.coinBook?.earned || []).filter((e) => his(e?.season)).forEach((e) => {
    const [kind, what] = String(e?.key || "").split("|");
    (book[kind] = book[kind] || []).push(what);
  });
  const n = (kind) => (book[kind] || []).length;
  return {
    mWins: games.filter((r) => resultOf(r) === "W").length,
    mStreak: Math.max(0, ...Object.values(longestRuns(games))),
    mTrophies: trophies.length,
    mTopTitles: trophies.filter((t) => t.kind === "league" && topTitle(state, t)).length,
    mCups: trophies.filter((t) => t.kind === "cup").length,
    mContinental: trophies.filter((t) => t.kind === "europe" && isTopContinental(state, t)).length,
    mWorldCups: trophies.filter((t) => t.kind === "tournament" && /world cup/i.test(t.name) && !/club/i.test(t.name)).length,
    mPromotions: seasons.filter((h) => h.move === "promoted").length,
    mTrebles: n("treble"),
    mUnbeaten: n("unbeaten"),
    mHundreds: n("hundred"),
    mGoldenBalls: n("ball"),
    mStars: n("star"),
    mGrads: n("grad"),
    mSeats: Math.max(0, ...(book.seats || []).map(num)),
    mClubs: new Set(managerSpells(state).map((s) => s.clubId)).size,
    mSeasons: seasons.length,
  };
}

function playerFigures(state) {
  const t = careerTotals(state);
  // (required here: the player career's reducer is large and only needed with one open)
  const { legacyOf } = require("../playercareer/pcReducer");
  return {
    pApps: t.apps,
    pGoals: t.goals,
    pAssists: t.assists,
    pClean: t.cleanSheets,
    pHats: t.hats,
    pOvr: t.ovr,
    pTrophies: t.trophies,
    pCaps: t.caps,
    pGolden: num(t.pc.golden),
    pLegacy: legacyOf(state).score,
  };
}

/** The figures of the career that is open ({} when none is, or with developer mode). */
export function careerFigures(state) {
  if (!state?.playerTeam || devOn(state)) return {};
  return safe(() => (state.pc ? playerFigures(state) : managerFigures(state)));
}

/** The figures of the Ultimate Team club ({} without one). */
export function ultimateFigures(ut) {
  if (!ut?.created) return {};
  return safe(() => ({
    uPacks: num(ut.stats?.packs),
    uWins: num(ut.stats?.wins),
    // Divisions climbed from the tenth: 5 is Division 5, 9 is Division 1
    uClimb: 10 - Math.max(1, Math.min(10, num(ut.division) || 10)),
    uCups: num(ut.cup?.titles),
    uDrafts: num(ut.draft?.titles),
    uPens: num(ut.pens?.best),
  }));
}

/** The best of both; the same object when nothing is better. */
export function betterOf(best, figures) {
  const up = Object.entries(figures || {}).filter(([k, v]) => num(v) > num(best?.[k]));
  return up.length ? { ...best, ...Object.fromEntries(up.map(([k, v]) => [k, Math.floor(num(v))])) } : best;
}

/** One achievement: { now, goal, share 0..1, done }. */
export function progressOf(a, best) {
  const now = Math.min(a.goal, num(best?.[a.metric]));
  return { now, goal: a.goal, share: now / a.goal, done: now >= a.goal };
}

/** Everything reached with these figures. */
export const reached = (best) => ACHIEVEMENTS.filter((a) => progressOf(a, best).done);
export const pointsOf = (ids) => ACHIEVEMENTS.reduce((n, a) => n + (ids[a.id] ? a.points : 0), 0);
