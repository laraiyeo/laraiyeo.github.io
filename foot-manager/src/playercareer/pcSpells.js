/**
 * pcSpells.js — his time at each club, to the week.
 *
 * `player.statistics[season]` is one sum for the whole season and moves with
 * him, so on its own it can't say what he did for which club. Each entry of
 * `pc.clubs` (newest first) therefore keeps where the sum stood:
 *
 *   { teamId, name, color, logo, from, fromW, to?, toW?, loan?, base?, left? }
 *     base   the season's sum on the day he came (only when he came mid-season)
 *     left   the season's sum on the day he went (only when he left mid-season)
 *
 * What he did at a club is the difference. Everything that is about a club
 * (rivals, the manager's goals, the new deal, the club list, the charts'
 * lines) reads it here; season and career totals stay pcCore.seasonLine.
 */
import { countLine, myPlayer, seasonLine } from "./pcCore";
import { getSeasonLength } from "../utils/weekFlow";

const same = (a, b) => String(a) === String(b);

/** One set of numbers minus an earlier one of the same season. */
export function lineDiff(a, b) {
  if (!b) return a;
  const out = Object.fromEntries(Object.keys(a).map((k) => [k, Math.max(0, (a[k] || 0) - (b[k] || 0))]));
  out.rating = out.rated ? Math.max(0, (a.rating * a.rated - (b.rating || 0) * (b.rated || 0)) / out.rated) : 0;
  return out;
}
/** Two sets of numbers together. */
export function lineSum(a, b) {
  const out = Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] || 0) + (b[k] || 0)]));
  out.rating = out.rated ? ((a.rating || 0) * (a.rated || 0) + (b.rating || 0) * (b.rated || 0)) / out.rated : 0;
  return out;
}

/** How many weeks a season had (this one: has). */
export const weeksOf = (state, season) => (season !== state.currentSeason && (state.pc.seasons || []).find((r) => r.season === season)?.weeks) || getSeasonLength(state);
/** Weeks gone by since { s, w }, over the summers too. */
export function weeksSince(state, at) {
  let n = state.currentWeek - (at.w || 0);
  for (let s = at.s; s < state.currentSeason; s++) n += weeksOf(state, s);
  return n;
}

/** His spells in a season, oldest first: [{ club, line, now }] */
export function spellsOf(state, season = state.currentSeason) {
  const all = seasonLine(state, season);
  return (state.pc.clubs || []).filter((c) => (c.from ?? 1) <= season && (c.to ?? state.currentSeason) >= season).reverse()
    .map((c) => ({ club: c, now: c.to == null, line: lineDiff(c.to === season && c.left ? c.left : all, c.from === season ? c.base : null) }));
}
/** What he has done this season for the club he's at. */
export function hereLine(state) {
  const c = state.pc.clubs?.[0], all = seasonLine(state);
  return c?.from === state.currentSeason && c.base ? lineDiff(all, c.base) : all;
}
/** How much of this season he's at his club for: 1, or less when he came during it. */
export function shareHere(state) {
  const c = state.pc.clubs?.[0], len = weeksOf(state, state.currentSeason);
  return c?.from === state.currentSeason && c.base ? Math.max(0.1, Math.min(1, (len - (c.fromW || 1) + 1) / len)) : 1;
}
/** The entry of a club he leaves now. (Before the first match of a new season it's the summer: he saw the old one out.) */
export function closeSpell(state, c) {
  const s = state.currentSeason, w = state.currentWeek;
  if (c.to != null) return c;
  if (w <= 1 && (c.from ?? 1) < s) return { ...c, to: s - 1, toW: weeksOf(state, s - 1) };
  return { ...c, to: s, toW: w, left: seasonLine(state) };
}
/** … and where a new one starts. */
export const openSpell = (state) => {
  const all = seasonLine(state);
  return { from: state.currentSeason, fromW: state.currentWeek, ...(all.apps || state.currentWeek > 1 ? { base: all } : {}) };
};
/** "S1, W1 – S1, W8", "S2, W1 – now" */
export const spanOf = (c) => `S${c.from ?? 1}, W${c.fromW || 1} – ${c.to == null ? "now" : `S${c.to}${c.toW ? `, W${c.toW}` : ""}`}`;
/** The club he was at in a week: in the week of a move, the new one. */
export function clubAt(clubs, s, w) {
  return (clubs || []).find((c) => (c.from ?? 1) < s || (c.from === s && (c.fromW || 1) <= w)) || clubs?.[clubs.length - 1] || null;
}

// ── Careers from before clubs had weeks ──────────────────────────────────────
const EMPTY = { apps: 0, goals: 0, assists: 0, cleanSheets: 0, motm: 0, saves: 0, yellow: 0, red: 0, minutes: 0, rating: 0, rated: 0 };
const fromLog = (list) => {
  const t = list.filter((l) => l.played).reduce((a, l) => ({ ...countLine(a, l), ...Object.fromEntries(["goals", "assists"].map((k) => [k, (a[k] || 0) + (l[k] || 0)])), apps: a.apps + 1, minutes: a.minutes + (l.minutes || 0), motm: a.motm + (l.motm ? 1 : 0), yellow: a.yellow + (l.stats?.yellow || 0), red: a.red + (l.stats?.red || 0), rating: a.rating + (l.rating || 0), rated: a.rated + (l.rating ? 1 : 0) }), { ...EMPTY });
  return { ...t, rating: t.rated ? t.rating / t.rated : 0 };
};
const fromComp = (list) => {
  const t = list.reduce((a, l) => ({ ...a, apps: a.apps + (l.ap || 0), goals: a.goals + (l.g || 0), assists: a.assists + (l.a || 0), cleanSheets: a.cleanSheets + (l.cs || 0), minutes: a.minutes + (l.mp || 0), conceded: a.conceded + (l.gc || 0), won: a.won + (l.tk || 0), rating: a.rating + (l.rs || 0) / 10, rated: a.rated + (l.rc || 0) }), { ...EMPTY, conceded: 0, won: 0 });
  return { ...t, rating: t.rated ? t.rating / t.rated : 0 };
};
/** Weeks and sums for clubs that have none yet, from his team history, his match log and his lines per club. */
export function withSpells(state) {
  const pc = state.pc;
  if (!pc?.clubs?.length || pc.clubs.every((c) => c.fromW != null)) return state;
  const me = myPlayer(state), hist = me?.teamHistory || [];
  let clubs = pc.clubs.map((c, i) => {
    if (c.fromW != null) return c;
    const at = hist[hist.length - 1 - i], h = at && same(at.teamId, c.teamId) ? at : hist.find((x) => same(x.teamId, c.teamId) && x.startSeason === c.from), out = { ...c, from: c.from ?? 1, fromW: h?.startWeek ?? 1 };
    if (c.to == null) return out;
    const w = h?.endWeek ?? weeksOf(state, c.to);
    return w <= 1 && out.from < c.to ? { ...out, to: c.to - 1, toW: weeksOf(state, c.to - 1) } : { ...out, toW: w };
  });
  for (const s of new Set(clubs.filter((c) => c.to != null && clubs.some((x) => x !== c && x.from === c.to)).map((c) => c.to))) {
    const idx = clubs.map((c, i) => i).filter((i) => clubs[i].from <= s && (clubs[i].to ?? state.currentSeason) >= s).reverse();
    if (idx.length < 2) continue;
    // (the log holds eighty matches: is all of that season still in it?)
    const log = pc.log || [], whole = log.length < 80 || log.some((l) => l.s < s), comp = [...(me?.compStats?.[s] || [])], byId = new Map((state.matches || []).map((m) => [m.id, m]));
    const mine = (whole ? log : []).filter((l) => l.s === s && !l.nation && l.comp !== "Friendly"), given = new Set();
    let sum = { ...EMPTY };
    idx.forEach((i, n) => {
      const c = clubs[i], next = idx[n + 1];
      if (n) clubs = clubs.map((x, j) => (j === i ? { ...x, base: sum } : x));
      if (next == null) return;
      // (a match in the week of the move: whose was it?)
      const own = (l) => !given.has(l) && (l.w < clubs[next].fromW || (l.w === clubs[next].fromW && byId.has(l.id) && !same(byId.get(l.id).homeTeam, clubs[next].teamId) && !same(byId.get(l.id).awayTeam, clubs[next].teamId)));
      const list = mine.filter(own), rows = comp.filter((l) => same(l.t, c.teamId) && !given.has(l));
      [...list, ...rows].forEach((l) => given.add(l));
      sum = lineSum(sum, whole ? fromLog(list) : fromComp(rows));
      const left = sum;
      clubs = clubs.map((x, j) => (j === i ? { ...x, left } : x));
    });
  }
  return { ...state, pc: { ...pc, clubs } };
}
