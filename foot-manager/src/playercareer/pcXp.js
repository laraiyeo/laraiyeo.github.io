/**
 * pcXp.js — what a medal teaches him: XP for titles, cups, promotion, the
 * summer's tournaments and personal awards, on top of what the matches gave.
 *
 * A season of matches brings about 3,000 XP to a squad player and up to 10,000
 * to a star (measured over whole seasons, r29_career.js). A league title in a
 * strong top division adds 650, a cup 400, the biggest nights about 1,000. Every honour is paid once, by its key
 * (`pc.xpPaid`), and written down with its season (`pc.xpLog`).
 */
import { AWARD_DEFS } from "../utils/awards";
import { EURO_COMPS } from "../utils/competitions";
import { leagueRules, squadRating } from "../utils/world";
import { gainXp } from "./pcLife";
import { myPlayer } from "./pcCore";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });

export const HONOUR_XP = {
  league: 650, cup: 400, leagueCup: 270, super: 130,
  europe: { UCL: 950, UEL: 620, UECL: 430 },
  tournament: { WC: 1100, EURO: 800, CWC: 700 },
  promotion: 300,
  award: { goldenBall: 750, goldenBoot: 400, playmaker: 340, goldenGlove: 380, bestDefender: 380, youngPlayer: 320 },
  world: 700, tournamentAward: 300,
};
/** Second and third place in the season's awards are worth something too. */
const PLACE = [0, 1, 0.5, 0.3];

/** How much a title in his league counts: the division, and how strong it is. */
export function leagueWeight(state) {
  const level = state.world?.meta?.[state.world?.userLeague]?.level || state.leagueData?.level || 1, clubs = (state.teams || []).filter((t) => !t.guest && t.players?.length), avg = clubs.reduce((a, t) => a + squadRating(t), 0) / Math.max(1, clubs.length);
  return Math.round(([1, 0.7, 0.5, 0.4][Math.min(3, Math.max(0, level - 1))]) * Math.max(0.7, Math.min(1.05, 0.7 + (avg - 62) / 40)) * 100) / 100;
}
const tidy = (v) => Math.max(10, Math.round(v / 10) * 10);

/** Everything of his that pays: [{ key, season, name, xp }]. `weight`: leagueWeight of the season it's from. */
export function payable(state, weight = leagueWeight(state)) {
  const pc = state.pc, id = String(pc.heroId), out = [], small = state.leagueCup?.name, final = state.world?.userLeague ? leagueRules(state, state.world.userLeague).title?.name : null;
  (state.playerTrophies?.[id] || []).forEach((h) => {
    const was = h.kind || String(h.key).split("|")[1], is = (n) => !!n && String(h.key).endsWith(`|${n.toLowerCase()}`);
    // (a league that plays off for its title: that cup is the championship)
    const kind = was === "cup" && is(final) ? "league" : was;
    const euro = kind === "europe" ? EURO_COMPS.find((c) => c.test.test(String(h.name)))?.key : null;
    const xp = kind === "league" ? HONOUR_XP.league * weight : kind === "europe" ? HONOUR_XP.europe[euro] || 620 : kind === "super" ? HONOUR_XP.super : (is(small) || /league cup/i.test(h.name) ? HONOUR_XP.leagueCup : HONOUR_XP.cup) * Math.max(0.7, weight);
    out.push({ key: h.key, season: h.season, name: h.name, xp: tidy(xp) });
  });
  (state.tournamentHonours?.[id] || []).forEach((h) => {
    const [, cup, what] = String(h.award).match(/^t_(.+)_([^_]+)$/) || [], full = HONOUR_XP.tournament[cup] || 700;
    out.push({ key: `${h.tid}_${h.award}`, season: h.season, name: h.name, xp: tidy(what === "winner" ? full : what === "runnerUp" ? full * 0.35 : HONOUR_XP.tournamentAward) });
  });
  (myPlayer(state)?.awards || []).forEach((h) => {
    const base = HONOUR_XP.award[h.award], rank = h.rank ?? 1;
    if (base && PLACE[rank]) out.push({ key: `aw_${h.season}_${h.award}`, season: h.season, name: `${AWARD_DEFS[h.award]?.name || h.award}${rank > 1 ? `, ${rank === 2 ? "second" : "third"} place` : ""}`, xp: tidy(base * PLACE[rank]) });
  });
  (pc.ownHonours || []).forEach((h) => out.push({ key: h.key, season: h.season, name: h.name, xp: /^gold_/.test(h.key) ? HONOUR_XP.world : 100 }));
  return out;
}
/** Pays what is new since the last time (`more`: what is no medal, a promotion). */
export function payHonours(state, weight, more = []) {
  const paid = new Set(state.pc.xpPaid || []), fresh = [...payable(state, weight), ...more].filter((h) => !paid.has(h.key));
  if (!fresh.length) return state;
  let s = state;
  const log = [];
  fresh.forEach((h) => {
    const r = gainXp(s, h.xp, { src: "h", season: h.season });
    s = r.state;
    log.push({ s: h.season, name: h.name, xp: r.gained });
  });
  return setPc(s, { xpPaid: [...paid, ...fresh.map((h) => h.key)].slice(-300), xpLog: [...log.reverse(), ...(s.pc.xpLog || [])].slice(0, 160) });
}
/** Careers from before this: what's already in the cabinet was paid as it was then. */
export const oldHonours = (state) => (state.pc.xpPaid ? state : setPc(state, { xpPaid: payable(state, 1).map((h) => h.key), xpLog: [], xpBook: state.pc.xpBook || {}, xpSince: { s: state.currentSeason, w: state.currentWeek } }));

/** A season's XP: { total, parts: [[label, n]], honours: [{ name, xp }], since } or null when it wasn't counted. */
export function seasonXp(pc, season) {
  const b = pc?.xpBook?.[season];
  if (!b) return null;
  const parts = [["Matches", b.m], ["Training and life", b.t], ["Goals reached", b.g], ["Titles and awards", b.h], ["Rivals and achievements", b.o]].filter(([, n]) => n);
  return { total: parts.reduce((a, [, n]) => a + n, 0), parts, honours: (pc.xpLog || []).filter((x) => x.s === season), since: pc.xpSince?.s === season && pc.xpSince.w > 1 ? pc.xpSince.w : null };
}
