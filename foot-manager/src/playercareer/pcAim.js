/**
 * pcAim.js — the club he dreams of. Only clubs that might want him are on the
 * list; each says exactly what it asks for before it signs him in the coming
 * summer or winter window. Meet all of it and the offer comes, no dice.
 */
import { AGENT } from "./pcData";
import { clamp, count, form, kindOf, lineOf, myPlayer, overallOf, seasonLine } from "./pcCore";
import { clubDirectory, filterClubs } from "../utils/changeClub";
import { squadRating } from "../utils/world";
import { aiTransferWindow } from "../utils/aiTransfers";
import { getSeasonLength } from "../utils/weekFlow";
import { diff } from "../utils/difficulty";

const same = (a, b) => String(a) === String(b);
const strengthOf = (state, teamId, fallback) => {
  const t = (state.teams || []).find((x) => same(x.id, teamId) && !x.guest);
  return Math.round(t ? squadRating(t) : state.world?.teams?.[String(teamId)]?.rating || fallback || 65);
};

/** How strong his own club is. */
export const clubStrength = (state) => strengthOf(state, state.playerTeam);

/** The two windows, the nearer one first: [{ id: "summer"|"january", name, open, weeks, season }] */
export function windows(state) {
  const len = getSeasonLength(state), now = aiTransferWindow(state.currentWeek, state.currentSeason), left = Math.max(0, len - state.currentWeek);
  let jan = null;
  for (let w = state.currentWeek; w <= len; w++) if (aiTransferWindow(w, state.currentSeason) === "january") { jan = w - state.currentWeek; break; }
  // (in his very first weeks there is no season behind him to be judged on: the summer window is next year's)
  const on = now === "summer" && !!state.pc?.seasons?.length;
  const summer = { id: "summer", name: "Summer", open: on, weeks: on ? 0 : left + 1, season: on ? state.currentSeason : state.currentSeason + 1 };
  const winter = { id: "january", name: "Winter", open: now === "january", weeks: jan ?? left + 22, season: jan == null ? state.currentSeason + 1 : state.currentSeason };
  return [summer, winter].sort((a, b) => a.weeks - b.weeks);
}
/** The numbers a club looks at: last season's while the summer window is open, this season's afterwards. */
const lineFor = (state, win) => (win === "summer" && aiTransferWindow(state.currentWeek, state.currentSeason) === "summer" && state.pc.seasons?.[0] ? state.pc.seasons[0].line : seasonLine(state));

/**
 * What a club asks for: [{ id, label, have, need, text, share, met }].
 * win: "summer" (a whole season to show it) or "january" (half of one).
 */
export function needsOf(state, club, win = windows(state)[0].id) {
  const pc = state.pc, me = myPlayer(state), st = club.strength ?? strengthOf(state, club.teamId), home = strengthOf(state, state.playerTeam), ovr = overallOf(pc), l = lineFor(state, win), a = AGENT[pc.agent] || AGENT.uncle, kind = kindOf(pc), line = lineOf(pc);
  const hard = 1 + diff(state, "squeeze"), step = clamp((st - home) / 10, 0, 1.6), half = win === "january" ? 0.45 : 1, len = getSeasonLength(state);
  // (a teenager with a future gets a little credit for it)
  const promise = (me?.age || 20) <= 21 ? Math.min(3, Math.max(0, pc.ceiling - ovr) * 0.12) : 0, level = Math.max(ovr >= st - 3 ? 0 : 50, Math.round(st - 3 - promise)), apps = Math.max(3, Math.round(len * (0.4 + step * 0.12) * half)), f = clamp(6.7 + step * 0.22 + (hard - 1), 6.6, 7.4);
  const out = [];
  const add = (id, icon, label, have, need, show = (v) => String(v)) => out.push({ id, icon, label, have, need, text: `${show(have)} / ${show(need)}`, share: clamp(have / Math.max(0.01, need), 0, 1), met: have >= need });
  if (level) add("overall", "star", `Reach ${level} overall`, ovr, level);
  add("apps", "shirt", `Play ${apps} matches ${half < 1 ? "by the winter" : "in a season"}`, l.apps || 0, apps);
  const g90 = { ST: 0.36, W: 0.24, CAM: 0.22, CM: 0.12 }[kind] || 0, n = (v) => Math.max(1, Math.round(v * hard));
  if (line === "GK" || line === "D" || kind === "CDM") {
    const c = n(apps * (0.18 + step * 0.05));
    add("clean", "shield-checkmark", `Keep ${c} clean sheet${c === 1 ? "" : "s"}`, l.cleanSheets || 0, c);
  } else {
    const g = n(apps * (g90 + 0.1 + step * 0.08));
    add("goals", "football", `${g} goal${g === 1 ? "" : "s"} and assists together`, (l.goals || 0) + (l.assists || 0), g);
  }
  const r = Math.round(f * 10) / 10;
  add("form", "pulse", `Form of ${r.toFixed(1)} over your last five`, Math.round(form(pc) * 10) / 10, r, (v) => v.toFixed(1));
  if (st >= 78) {
    const fans = [150000, 400000, 1000000, 2500000][clamp(Math.floor((st - 78) / 3), 0, 3)];
    add("fans", "people", `${count(fans)} followers: they buy names too`, pc.followers, fans, count);
  }
  if (a.reach < 99 && st > 68) out.push({ id: "agent", icon: "briefcase", label: a.reach + 2 >= st ? "An agent they'll listen to" : `A better agent: ${a.name} can't reach them`, have: a.reach + 2, need: st, text: a.reach + 2 >= st ? "Yes" : "No", share: clamp((a.reach + 2) / st, 0, 1), met: a.reach + 2 >= st });
  if (pc.loan) out.push({ id: "loan", icon: "swap-horizontal", label: "Finish your loan first", have: 0, need: 1, text: "No", share: 0, met: false });
  return out;
}

const LOOKS = [[0.999, "Ready to sign you", "good"], [0.85, "Keeping a close eye", "good"], [0.45, "Interested", "mid"], [0, "Heard the name", "low"]];
/** Every club that might be interested, strongest first (no needs worked out yet). */
export function candidates(state) {
  const pc = state.pc, me = myPlayer(state);
  if (!me) return [];
  const ovr = overallOf(pc), promise = me.age <= 21 ? Math.min(4, Math.max(0, pc.ceiling - ovr) * 0.16) : 0, worth = ovr + promise + clamp((form(pc) - 6.8) * 2, -2, 3), home = strengthOf(state, state.playerTeam);
  return filterClubs(clubDirectory(state), {}).filter((c) => !same(c.teamId, state.playerTeam) && c.strength <= worth + 7 && c.strength >= Math.min(home, ovr) - 1 && !(pc.refused || []).some((r) => same(r.teamId, c.teamId) && r.season === state.currentSeason)).sort((x, y) => y.strength - x.strength || (x.name < y.name ? -1 : 1));
}
/**
 * The world's countries and leagues with how many clubs there might want him:
 * [{ country, flag, n, lo, hi, leagues: [{ key, name, n, lo, hi }] }] (lo, hi:
 * the weakest and the strongest club). His club's country first, then the
 * ones with interest, then the rest.
 */
export function aimPlaces(state, list = candidates(state)) {
  const dir = clubDirectory(state), want = new Set(list.map((c) => String(c.teamId)));
  const sum = (clubs) => ({ n: clubs.filter((c) => want.has(String(c.teamId))).length, lo: Math.min(...clubs.map((c) => c.strength)), hi: Math.max(...clubs.map((c) => c.strength)) });
  return dir.countries.map((c) => ({ country: c.country, flag: c.flag, ...sum(c.leagues.flatMap((l) => l.clubs)), leagues: c.leagues.map((l) => ({ key: l.key, name: l.name, ...sum(l.clubs) })) }))
    .sort((x, y) => (y.country === dir.homeCountry) - (x.country === dir.homeCountry) || (y.n > 0) - (x.n > 0) || (x.country < y.country ? -1 : 1));
}
/** The ones to show, the keenest first: [{ …club, needs, met, share, look, tone }]. `where`: { country, league } to look in one place only. */
export function suitors(state, { country, league } = {}, list = candidates(state)) {
  // The best of them, a few from every level so there's a short road and a long one (one country: all it has, up to forty)
  const sorted = list.filter((c) => (!country || c.country === country) && (!league || c.leagueKey === league)), most = country ? 40 : 26, step = Math.max(1, sorted.length / most), pick = [];
  for (let i = 0; i < sorted.length && pick.length < most; i += step) pick.push(sorted[Math.floor(i)]);
  const home2 = sorted.filter((c) => !c.foreign && !pick.includes(c)).slice(0, 8);
  return [...pick, ...home2].map((c) => withNeeds(state, c, windowFor(state, c).id)).sort((a, b) => b.share - a.share || b.strength - a.strength);
}
/** The window to aim at: the nearer one, or the winter's when last season's numbers weren't enough for the open summer one. */
export function windowFor(state, c) {
  const [a, b] = windows(state);
  return a.id === "summer" && a.open && !needsOf(state, c, "summer").every((x) => x.met) ? b : a;
}
export function withNeeds(state, c, win) {
  const needs = needsOf(state, c, win), met = needs.filter((x) => x.met).length, share = needs.reduce((a, x) => a + (x.met ? 1 : Math.pow(x.share, 3)), 0) / Math.max(1, needs.length), all = met === needs.length;
  const [, look, tone] = all ? LOOKS[0] : LOOKS.slice(1).find(([n]) => share >= n);
  return { ...c, needs, met, share, all, look, tone };
}
/** The club he has picked, as it stands: { club, win, needs, met, all, share, strength } or null. */
export function aimState(state, win) {
  const aim = state.pc?.aim;
  if (!aim) return null;
  const c = { ...aim, strength: strengthOf(state, aim.teamId, aim.strength) }, w = win ? windows(state).find((x) => x.id === win) : windowFor(state, c);
  return { ...withNeeds(state, c, w.id), win: w };
}
