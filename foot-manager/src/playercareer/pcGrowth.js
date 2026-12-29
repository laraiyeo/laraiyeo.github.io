/**
 * pcGrowth.js — how he changes over time: the kind of career he's growing
 * into, how good he is on the day (form, morale, sharpness, tiredness), the
 * weekly record behind the charts, and what his badges add.
 */
import { clamp, form, growthOf, hasPerk, isKeeper, myPlayer, overallExact, overallOf, seasonLine } from "./pcCore";
import { ATTRS, ATTR_GROUPS, BADGE_ATTRS, BOOTS, GK_ATTRS } from "./pcData";
import { clubAt, spellsOf } from "./pcSpells";
import { BADGE_DEFINITIONS, BADGE_TIERS, calculateBadgeProgress, getPlayerCareerStats, nextBadgeTier, normalizeBadgeLevel } from "../utils/badgeSystem";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });

// ── On the day ───────────────────────────────────────────────────────────────
export const sharpOf = (pc) => pc?.sharp ?? 70;
const SHARP = [[80, "Match sharp"], [62, "Sharp"], [45, "Short of matches"], [25, "Rusty"], [0, "Unfit"]];
export const sharpWord = (v) => SHARP.find(([n]) => v >= n)[1];
/** What moves him up or down today: { total, parts: [{ id, label, v, why }] }. The young swing more. */
export function dayOf(state) {
  const pc = state.pc, me = myPlayer(state), g = growthOf(pc), young = (me?.age || 20) <= 21 ? 1.2 : (me?.age || 20) >= 30 ? 0.85 : 1, k = g.swing * young, f = form(pc), mor = me?.morale ?? 75, sh = sharpOf(pc), knock = pc.knock;
  const parts = [
    { id: "form", label: "Form", v: clamp((f - 6.8) * 1.7 * k, -2.8, 2.8), why: `${f.toFixed(1)} over the last five` },
    { id: "morale", label: "Morale", v: clamp(((mor - 70) / 14) * k, -2.8, 2), why: `${Math.round(mor)} of 100` },
    // (being sharp is what's expected: it only ever takes away)
    { id: "sharp", label: "Sharpness", v: sh >= 62 ? 0 : -clamp((62 - sh) / 18, 0, 3), why: sharpWord(sh) },
    knock ? { id: "knock", label: "Knock", v: -2, why: `${knock.weeks} week${knock.weeks === 1 ? "" : "s"} until it's gone` } : null,
  ].filter(Boolean);
  return { total: parts.reduce((a, p) => a + p.v, 0), parts };
}
export const todayOf = (state) => clamp(Math.round(overallOf(state.pc) + dayOf(state).total), 30, 99);
/** The same for the squad list and the player's page, shaped like overallToday there: himself on the day, as on his own screens. (null: somebody else) */
export const heroToday = (state, p) => {
  if (!p || !state?.pc || state.pc.heroId !== p.id) return null;
  const base = p.overall || overallOf(state.pc), eff = todayOf(state);
  return { base, eff, drop: base - eff };
};
/** After a week: matches keep him sharp, drills help a little, sitting out costs. */
export const sharpWeek = (pc, minutes, drills, injured) => clamp(sharpOf(pc) + (minutes > 0 ? 3 + minutes * 0.07 : (injured ? -11 : -6) * (hasPerk(pc, "ready") ? 0.5 : 1)) + drills * 1.8, 0, 100);

// ── The record behind the charts ─────────────────────────────────────────────
const one = (v) => Math.round(v * 10) / 10;
export const groupsNow = (pc) => Object.fromEntries(ATTR_GROUPS.filter((g) => isKeeper(pc) || g.id !== "keeping").map((g) => [g.id, one(g.attrs.reduce((a, k) => a + pc.attrs[k], 0) / g.attrs.length)]));
/** One point: { s, w, o overall, d on the day, f form, e energy, v value, n followers, l level } */
const pointOf = (state) => {
  const pc = state.pc, me = myPlayer(state), played = (pc.log || []).some((l) => l.rating);
  return { s: state.currentSeason, w: state.currentWeek, o: one(overallExact(pc.attrs, pc.role)), d: todayOf(state), f: played ? one(form(pc)) : null, e: Math.round(me?.fitness ?? 100), v: me?.value || 0, n: pc.followers, l: pc.level };
};
/** The last two seasons week by week; older ones every fourth week, their last one and the weeks he changed clubs, so a long career stays small. */
export function track(state) {
  const p = pointOf(state), old = (state.pc.track || []).filter((x) => !(x.s === p.s && x.w === p.w));
  const moved = new Set((state.pc.clubs || []).map((c) => `${c.from}:${c.fromW}`)), kept = old.filter((x, i) => x.s >= p.s - 1 || x.w % 4 === 1 || (old[i + 1] && old[i + 1].s !== x.s) || moved.has(`${x.s}:${x.w}`));
  const start = state.pc.start || { s: p.s, w: p.w, o: p.o, groups: groupsNow(state.pc) };
  return setPc(state, { track: [...kept, p].slice(-420), start });
}
const trackOf = (state) => {
  const now = pointOf(state);
  return [...(state.pc.track || []).filter((x) => !(x.s === now.s && x.w === now.w)), now];
};
/** The chart's points: [{ label, value, s, w, club }] for "season" or "career". `club`: the entry of pc.clubs he was at. */
export function trackSeries(state, key, range = "career") {
  const season = state.currentSeason, all = trackOf(state), clubs = state.pc.clubs || [];
  const list = (range === "season" ? all.filter((x) => x.s === season) : all).filter((x) => x[key] != null).map((x) => ({ ...x, club: clubAt(clubs, x.s, x.w) }));
  // (at most about sixty points on a phone's width)
  const step = Math.max(1, Math.ceil(list.length / 60));
  return list.filter((x, i) => !i || (list.length - 1 - i) % step === 0 || x.club !== list[i - 1].club).map((x) => ({ label: range === "season" ? `W${x.w}` : `S${x.s}`, full: `Season ${x.s}, week ${x.w}`, value: x[key], s: x.s, w: x.w, club: x.club }));
}
/** A career in one row a season: where a number stood at its start and at its end, or its average. [{ s, from, to, avg, now }] */
export function seasonRanges(state, key) {
  const by = new Map();
  trackOf(state).forEach((x) => x[key] != null && by.set(x.s, [...(by.get(x.s) || []), x[key]]));
  return [...by].sort((a, b) => a[0] - b[0]).map(([s, v]) => ({ s, from: v[0], to: v[v.length - 1], avg: v.reduce((a, x) => a + x, 0) / v.length, now: s === state.currentSeason }));
}
/** Season totals, oldest first, with this one: [{ label, value, parts: [{ value, club }], … }] (`parts`: what he did for each club) */
export function seasonSeries(state, key) {
  const parts = (season) => { const list = spellsOf(state, season), has = list.filter((x) => x.line.apps); return (has.length ? has : list.slice(-1)).map((x) => ({ value: x.line[key] || 0, club: x.club })); };
  const done = [...(state.pc.seasons || [])].reverse().filter((r) => r.season !== state.currentSeason).map((r) => ({ label: `S${r.season}`, value: r.line?.[key] || 0, apps: r.line?.apps || 0, parts: parts(r.season), club: [...new Set(parts(r.season).map((x) => x.club.name))].join(", ") || r.club }));
  const l = seasonLine(state);
  return [...done, { label: `S${state.currentSeason}`, value: l[key] || 0, apps: l.apps, parts: parts(state.currentSeason), club: [...new Set(parts(state.currentSeason).map((x) => x.club.name))].join(", "), now: true }];
}

// ── Records ──────────────────────────────────────────────────────────────────
/** His own bests, kept up after every match. */
export function noteRecords(state, line) {
  const r = { ...(state.pc.records || {}) }, put = (id, v, text) => v > (r[id]?.v || 0) && (r[id] = { v, text, s: line.s, w: line.w });
  put("rating", line.rating || 0, `${line.us}-${line.them} against ${line.opp}`);
  put("goals", line.goals || 0, `against ${line.opp}`);
  put("saves", line.saves || 0, `against ${line.opp}`);
  put("win", line.won ? line.us - line.them : 0, `${line.us}-${line.them} against ${line.opp}`);
  // Runs of matches with a goal, and of matches at 7.0 or better
  const run = { ...(state.pc.runs || { scoring: 0, good: 0 }) };
  run.scoring = line.goals > 0 ? run.scoring + 1 : 0;
  run.good = line.rating >= 7 ? run.good + 1 : 0;
  run.shut = line.them === 0 && line.minutes >= 60 ? (run.shut || 0) + 1 : 0;
  put("won", line.stats?.won || 0, `against ${line.opp}`);
  put("keyPasses", line.stats?.keyPasses || 0, `against ${line.opp}`);
  put("shut", run.shut, "clean sheets in a row");
  put("scoring", run.scoring, "matches in a row with a goal");
  put("good", run.good, "matches in a row at 7.0 or better");
  return setPc(state, { records: r, runs: run });
}
// [id, label, format, who it's for (pcData.js isFor)]
export const RECORDS = [["rating", "Best rating", (v) => v.toFixed(1)], ["goals", "Most goals in a match", null, "field"], ["saves", "Most saves in a match", null, "GK"], ["shut", "Clean sheets in a row", null, "back"], ["won", "Most balls won in a match", null, "field"], ["keyPasses", "Most chances created in a match", null, "field"], ["scoring", "Longest scoring run", null, "field"], ["good", "Longest good run"], ["win", "Biggest win"]];

// ── Badges ───────────────────────────────────────────────────────────────────
const TIER_ADD = { bronze: 1, silver: 1, gold: 2, diamond: 3 };
/** What his badges add on match day: { attr: n } (never more than 4 on one attribute). */
export function badgeBonus(me) {
  const out = {};
  Object.entries(me?.badges || {}).forEach(([id, lv]) => {
    const t = normalizeBadgeLevel(lv);
    if (t) (BADGE_ATTRS[id] || []).forEach((k) => (out[k] = Math.min(4, (out[k] || 0) + TIER_ADD[t])));
  });
  return out;
}
export const badgeAdd = (level) => TIER_ADD[normalizeBadgeLevel(level)] || 0;
const KEEPER_ONLY = new Set(["SHOT_STOPPER", "SAFE_HANDS", "PENALTY_STOPPER"]), FIELD_ONLY = new Set(["POWER", "ACCURACY", "FINISHER", "HAT_TRICK_HERO", "DRIBBLER", "SHOWBOAT", "FOUL_MAGNET", "AERIAL", "SPEEDSTER", "DEFENDER", "INTERCEPTOR", "CREATOR", "PLAYMAKER", "ROCK"]);
/** Every badge he can win: [{ id, badge, level, next, needs: [{ stat, have, need, share }], share }] — won ones and nearly won ones first. */
export function badgeList(state) {
  const me = myPlayer(state), gk = isKeeper(state.pc);
  if (!me) return [];
  const stats = getPlayerCareerStats(me);
  return Object.entries(BADGE_DEFINITIONS).filter(([id]) => (gk ? !FIELD_ONLY.has(id) : !KEEPER_ONLY.has(id))).map(([id, badge]) => {
    const level = normalizeBadgeLevel(me.badges?.[id]), progress = calculateBadgeProgress(me, id, stats), next = nextBadgeTier(level, progress);
    const needs = next ? Object.entries(badge.requirements[next]).map(([stat, need]) => {
      const have = Math.round((stats[stat] || 0) * 100) / 100;
      return { stat, have, need, share: clamp(have / need, 0, 1) };
    }) : [];
    return { id, badge, level, next, needs, share: needs.length ? needs.reduce((a, n) => a + n.share, 0) / needs.length : 1 };
  }).sort((a, b) => BADGE_TIERS.indexOf(b.level) - BADGE_TIERS.indexOf(a.level) || b.share - a.share);
}

// ── The people's mood (pcPeople.js) ──────────────────────────────────────────
export const crowdOf = (pc) => pc?.crowd ?? 50;
export const mediaOf = (pc) => pc?.media ?? 50;
/** Match-day lift from the stands (his home ground only). */
export const crowdLift = (pc, home) => (home ? clamp((crowdOf(pc) - 50) / 25, -1.6, 1.6) : 0);
export const mediaRate = (pc) => 1 + clamp((mediaOf(pc) - 50) / 190, -0.22, 0.22);
/** Things said and done reach the supporters and the press too: a bundle of effects → a nudge. */
export const nudgeOf = (fx) => ({ crowd: (fx.crowd || 0) + (fx.heart || 0) * 0.5 + (fx.fans || 0) * 25, media: (fx.media || 0) + (fx.showman || 0) * 0.6 + (fx.fans || 0) * 15 });

/** Match-day attributes: boots, badges and the day he's having on top. */
export function matchAttrs(state, { big = false, home = false } = {}) {
  const pc = state.pc, out = { ...pc.attrs }, add = (o) => Object.entries(o || {}).forEach(([k, v]) => (out[k] = Math.min(99, out[k] + v)));
  add(BOOTS.find((b) => b.id === pc.boots)?.bonus);
  add(badgeBonus(myPlayer(state)));
  const mood = dayOf(state).total + crowdLift(pc, home) + (big && hasPerk(pc, "biggame") ? 4 : 0) + (home && hasPerk(pc, "homehero") ? 2 : 0) + (pc.edge ? 1.5 : 0);
  ATTRS.forEach((k) => !GK_ATTRS.includes(k) === !isKeeper(pc) && (out[k] = clamp(out[k] + mood, 10, 99)));
  if (isKeeper(pc)) GK_ATTRS.forEach((k) => (out[k] = clamp(out[k], 10, 99)));
  return out;
}
