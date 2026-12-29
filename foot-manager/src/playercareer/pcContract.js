/**
 * pcContract.js — what is in a contract, and what comes of it.
 *
 *   TERMS / costOf / limitOf / propose   the talks: every clause has a price.
 *       The club adds up what the whole package should cost them in a season
 *       and holds it against what he's worth to them: under it they sign,
 *       a little over it they come back with their own numbers, far over it
 *       they say no (and walk away if he keeps pushing).
 *   payMatch / payOnce / payTrophies / paySeason   clauses paid when they're
 *       earned, each written into the contract's own ledger (`contract.paid`).
 *   renewState   what he has to show for a new deal; pcAgent.offersWeek and
 *       freeAgentOffers decide with exactly this.
 */
import { AGENT } from "./pcData";
import { clamp, clauseFits, form, hasPerk, kindOf, money, myClub, myPlayer, overallOf, pcMail, roll, seasonLine } from "./pcCore";
import { hereLine, shareHere, spellsOf, weeksSince } from "./pcSpells";
import { squadRating } from "../utils/world";
import { getSeasonLength } from "../utils/weekFlow";
import { playerWage } from "../utils/customSquad";
import { diff } from "../utils/difficulty";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
const DEFENDS = new Set(["GK", "CB", "FB", "CDM"]);
export const ROLES = { star: { name: "Star player", text: "The team is built around you" }, key: { name: "Key player", text: "Starts when fit" }, squad: { name: "Squad player", text: "Rotation: some starts, some benches" }, prospect: { name: "Prospect", text: "Minutes have to be earned" } };

export const clubStrength = (state, teamId = state.playerTeam) => {
  const t = (state.teams || []).find((x) => same(x.id, teamId) && !x.guest);
  return Math.round(t ? squadRating(t) : state.world?.teams?.[String(teamId)]?.rating || 65);
};
/** What a club of that strength pays a week. */
export function wageAt(state, strength, role = "squad") {
  const me = myPlayer(state), base = playerWage({ overall: overallOf(state.pc), age: Math.max(21, me?.age || 21) });
  return Math.max(500, Math.round((base * (hasPerk(state.pc, "bargainer") ? 1.08 : 1) * Math.pow(strength / 74, 2.4) * { star: 1.3, key: 1.1, squad: 0.9, prospect: 0.65 }[role] * (1 + Math.min(0.3, Math.log10(Math.max(1, state.pc.followers / 100000)) * 0.08))) / 50) * 50);
}

// ── The clauses ──────────────────────────────────────────────────────────────
/** A tidy step: 50s for small sums, 500s and thousands for big ones. */
const tidy = (v) => {
  const p = v >= 200000 ? 10000 : v >= 40000 ? 1000 : v >= 5000 ? 500 : 50;
  return Math.max(p, Math.round(v / p) * p);
};
/**
 * Everything that can be talked about. step / max: in weeks of the wage the
 * club came with. `per`: how its price is shown.
 */
export const TERMS = [
  { id: "wage", icon: "cash", label: "Wage", per: "a week", step: 0.04, min: 0.6, max: 2 },
  { id: "signing", icon: "gift", label: "Signing bonus", per: "once, on the day", step: 1, max: 30 },
  // (the ones his position is paid for: pcCore.js CLAUSE_FOR)
  { id: "goalBonus", icon: "football", label: "Per goal", per: "a goal", step: 0.1, max: 1.5, clause: true },
  { id: "hatBonus", icon: "flame", label: "Hat-trick", per: "a hat-trick", step: 0.25, max: 4, clause: true },
  { id: "assistBonus", icon: "git-network", label: "Per assist", per: "an assist", step: 0.1, max: 1.2, clause: true },
  { id: "keyBonus", icon: "key", label: "Per chance created", per: "a chance created", step: 0.04, max: 0.5, clause: true },
  { id: "cleanBonus", icon: "shield-checkmark", label: "Per clean sheet", per: "a clean sheet", step: 0.1, max: 1.2, clause: true },
  { id: "saveBonus", icon: "hand-left", label: "Per save", per: "a save", step: 0.02, max: 0.25, clause: true },
  { id: "penSaveBonus", icon: "disc", label: "Penalty saved", per: "a penalty saved", step: 0.25, max: 3, clause: true },
  { id: "ballBonus", icon: "footsteps", label: "Per ball won back", per: "a ball won back", step: 0.02, max: 0.3, clause: true },
  { id: "motmBonus", icon: "star", label: "Man of the match", per: "each time", step: 0.2, max: 2, clause: true },
  { id: "winBonus", icon: "thumbs-up", label: "Per win", per: "a win", step: 0.05, max: 0.6, clause: true },
  { id: "appBonus", icon: "shirt", label: "Per appearance", per: "a match", step: 0.05, max: 0.6, clause: true },
  { id: "titleBonus", icon: "trophy", label: "Championship", per: "a league title", step: 2, max: 24, clause: true },
  { id: "cupBonus", icon: "wine", label: "Domestic cup", per: "a cup", step: 1, max: 14, clause: true },
  { id: "euroBonus", icon: "earth", label: "European trophy", per: "a trophy", step: 2, max: 24, clause: true },
  { id: "levelBonus", icon: "trending-up", label: "Promotion or survival", per: "each season", step: 1, max: 14, clause: true },
  { id: "loyalty", icon: "heart", label: "Loyalty bonus", per: "each season you see out", step: 0.5, max: 10, clause: true },
  { id: "raise", icon: "arrow-up-circle", label: "Yearly raise", per: "every summer", pct: true, step: 0.02, max: 0.14 },
  { id: "release", icon: "exit", label: "Release clause", per: "and a club can have you", release: true },
  { id: "years", icon: "calendar", label: "Length", years: true },
  { id: "role", icon: "person", label: "Role", role: true },
];
export const TERM = Object.fromEntries(TERMS.map((t) => [t.id, t]));
const NEW = ["hatBonus", "keyBonus", "saveBonus", "penSaveBonus", "ballBonus", "motmBonus", "titleBonus", "cupBonus", "euroBonus", "levelBonus", "loyalty", "raise"];
/** Contracts from before win bonuses had a line of their own paid a twentieth of a week's wage. */
export const winPay = (c) => c?.winBonus ?? Math.round((c?.wage || 0) * 0.05);
const read = (o, id) => (id === "winBonus" ? winPay(o) : id === "role" ? o.role : o[id] || 0);
/** The terms this offer has on the table (the league's clause carries its name). */
export function termsFor(state, o) {
  const { level } = standing(state, o.teamId), kind = kindOf(state.pc);
  return TERMS.filter((t) => clauseFits(t.id, kind) && !(t.id === "signing" && o.years < 1)).map((t) => (t.id === "levelBonus" ? { ...t, label: level > 1 ? "Promotion" : "Staying up", per: level > 1 ? "when you go up" : "each season you stay up" } : t));
}
const ROLE_LADDER = ["prospect", "squad", "key", "star"];
const RELEASES = [0, 3, 2.4, 1.9, 1.5, 1.2];
/** One step up or down from what `terms` says now. */
export function stepTerm(state, o, terms, id, dir) {
  const t = TERM[id], base = (o.open || o).wage, now = terms[id] ?? read(o, id);
  if (t.role) return ROLE_LADDER[clamp(ROLE_LADDER.indexOf(now) + dir, 0, 3)];
  if (t.years) return clamp(now + dir, 1, 5);
  if (t.pct) return clamp(Math.round((now + dir * t.step) * 100) / 100, 0, t.max);
  if (t.release) {
    // From "none" down: the lower it is, the easier he can leave, and the more it costs them
    const v = myPlayer(state)?.value || 1e6, list = RELEASES.map((k) => Math.round((v * k) / 100000) * 100000), i = now ? list.reduce((b, x, j) => (j && Math.abs(x - now) < Math.abs(list[b] - now) ? j : b), 1) : 0;
    return list[clamp(i + dir, 0, list.length - 1)];
  }
  const step = tidy(base * t.step), min = id === "wage" ? tidy(base * t.min) : 0;
  const v = clamp(now + dir * step, min, Math.max(now, tidy(base * t.max)));
  return v < step * 0.6 ? 0 : v;
}
/** How a term reads: "$1,200", "4%", "3 seasons", "Key player". */
export const showTerm = (id, v) => (id === "role" ? ROLES[v]?.name.replace(" player", "") : id === "years" ? `${v} season${v === 1 ? "" : "s"}` : id === "raise" ? (v ? `+${Math.round(v * 100)}%` : "None") : v ? money(v) : "None");

// ── What a package costs them ────────────────────────────────────────────────
/** A club's place among its league's by strength: { rank, of, level }. */
export function standing(state, teamId) {
  const w = state.world, own = (state.teams || []).some((t) => !t.guest && same(t.id, teamId));
  if (own) {
    const list = state.teams.filter((t) => !t.guest).map((t) => ({ id: t.id, r: squadRating(t) })).sort((a, b) => b.r - a.r);
    return { rank: 1 + list.findIndex((x) => same(x.id, teamId)), of: list.length, level: w?.meta?.[w.userLeague]?.level || state.leagueData?.level || 1 };
  }
  const key = Object.keys(w?.leagues || {}).find((k) => (w.leagues[k]?.teams || []).some((id) => same(id, teamId)));
  if (!key) return { rank: 8, of: 18, level: 1 };
  const list = w.leagues[key].teams.map((id) => ({ id, r: w.teams?.[id]?.rating || 60 })).sort((a, b) => b.r - a.r);
  return { rank: 1 + list.findIndex((x) => same(x.id, teamId)), of: list.length, level: w.meta?.[key]?.level || 1 };
}
const G90 = { ST: 0.42, W: 0.28, CAM: 0.26, CM: 0.16, CDM: 0.07, FB: 0.06, CB: 0.06 }, A90 = { ST: 0.12, W: 0.2, CAM: 0.22, CM: 0.16, CDM: 0.09, FB: 0.15, CB: 0.03 };
const WON90 = { CB: 2.2, FB: 1.9, CDM: 1.6, CM: 1.2 }, KEY90 = { CDM: 0.25, CM: 0.4, CAM: 0.6, W: 0.4 }, HAT90 = { ST: 0.025, W: 0.012, CAM: 0.008 };
/** What a season with him should bring: how often each clause would be paid (his own numbers count for more the more of them there are). */
export function expectOf(state, o) {
  const pc = state.pc, kind = kindOf(pc), len = getSeasonLength(state), at = standing(state, o.teamId), top = 1 - (at.rank - 1) / Math.max(1, at.of - 1);
  const lines = [seasonLine(state), ...(pc.seasons || []).slice(0, 2).filter((r) => r.season !== state.currentSeason).map((r) => r.line)].filter(Boolean), sum = (k) => lines.reduce((a, l) => a + (l[k] || 0), 0), games = sum("apps");
  const rate = (k, usual) => (sum(k) + usual * 14) / (games + 14), apps = len * { star: 0.84, key: 0.76, squad: 0.55, prospect: 0.38 }[o.role];
  return {
    len, apps, goalBonus: apps * rate("goals", G90[kind] || 0), assistBonus: apps * rate("assists", A90[kind] || 0), cleanBonus: apps * rate("cleanSheets", 0.16 + top * 0.18), saveBonus: apps * rate("saves", 1.9), penSaveBonus: apps * rate("penSaves", 0.02), ballBonus: apps * rate("won", WON90[kind] || 0), keyBonus: apps * rate("keyPasses", KEY90[kind] || 0), hatBonus: apps * ((HAT90[kind] || 0) * 14 + (pc.hats || 0) * 0.5) / (14 + games), motmBonus: apps * rate("motm", 0.08), appBonus: apps, winBonus: apps * (0.24 + top * 0.36),
    titleBonus: [0.5, 0.24, 0.12, 0.06, 0.03][at.rank - 1] ?? 0.008, cupBonus: at.level > 1 ? 0.01 : [0.2, 0.15, 0.1, 0.08, 0.06][at.rank - 1] ?? 0.03, euroBonus: o.strength >= 84 ? 0.14 : o.strength >= 80 ? 0.07 : o.strength >= 76 ? 0.03 : 0.004,
    levelBonus: at.level > 1 ? [0.6, 0.5, 0.35, 0.25, 0.18, 0.12][at.rank - 1] ?? 0.05 : at.rank > at.of - 3 ? 0.45 : at.rank > at.of - 6 ? 0.7 : 0.95, loyalty: 1,
  };
}
/** What the whole package should cost the club in a season. { total, parts: { termId: sum } } */
export function costOf(state, o, x = expectOf(state, o)) {
  const parts = { wage: o.wage * x.len, signing: (o.signing || 0) / Math.max(1, o.years || 1) };
  const kind = kindOf(state.pc);
  TERMS.filter((t) => t.clause && clauseFits(t.id, kind)).forEach((t) => (parts[t.id] = read(o, t.id) * (x[t.id] || 0)));
  parts.raise = o.wage * x.len * (o.raise || 0) * Math.max(0, (o.years || 1) - 1) * 0.5;
  // (a low release clause is a club that can be robbed)
  parts.release = o.release ? o.wage * x.len * 0.08 * clamp((myPlayer(state)?.value || 1e6) / o.release, 0.1, 1) : 0;
  return { total: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)), parts };
}
/** The most they'd go to, for a player worth what he is to them. */
export function limitOf(state, o) {
  const open = { ...o, ...(o.open || {}) }, pc = state.pc, skill = AGENT[pc.agent]?.skill || 0;
  const plain = costOf(state, { ...open, wage: Math.max(1, wageAt(state, o.strength, open.role)) }).total, now = costOf(state, open).total;
  const k = 1.1 + skill * 0.03 + clamp((form(pc) - 6.8) * 0.09, -0.06, 0.09) + (o.keen ? 0.04 : 0) - (pc.request === "transfer" ? 0.04 : 0);
  return Math.round(Math.max(plain * k, now * (1.05 + skill * 0.01)));
}
/** His agent's guess at it: the better the agent, the closer. */
export function guessOf(state, o) {
  const off = (roll(o.id, "guess") - 0.5) * (0.13 - (AGENT[state.pc.agent]?.skill || 0) * 0.026);
  return Math.round((limitOf(state, o) * (1 + off)) / 1000) * 1000;
}
export const ROUNDS = 4;
const ROLE_AT = { star: 2, key: -1.5, squad: -99, prospect: -99 };
const PLAIN = { squad: 0, prospect: -1, key: 1, star: 2 };
/** What he'd be asking for, as a whole: { cost, guess, tone, word } — for the bar in the talks. */
export function outlook(state, o, terms = {}) {
  const cost = costOf(state, { ...o, ...terms }).total, guess = guessOf(state, o), r = cost / Math.max(1, guess), role = roleTooBig(state, o, terms);
  const [tone, word] = role ? ["bad", `They don't see you as a ${ROLES[terms.role].name.toLowerCase()} yet`] : r <= 0.98 ? ["good", "They should say yes"] : r <= 1.03 ? ["mid", "Right at their limit"] : r <= 1.13 ? ["mid", "They'll come back with less"] : ["bad", "Your agent thinks that's too much"];
  return { cost, guess, tone, word };
}
const roleTooBig = (state, o, terms) => terms.role && PLAIN[terms.role] > PLAIN[(o.open || o).role] && overallOf(state.pc) < o.strength + ROLE_AT[terms.role];
/** Only what may be asked, inside its limits. */
function clean(state, o, terms) {
  const out = {}, base = (o.open || o).wage;
  termsFor(state, o).forEach((t) => {
    const v = terms?.[t.id];
    if (v == null || v === read(o, t.id)) return;
    if (t.role) ROLES[v] && (out.role = v);
    else if (t.years) out.years = clamp(Math.round(v), 1, 5);
    else if (t.pct) out[t.id] = clamp(v, 0, t.max);
    else if (t.release) out.release = Math.max(0, Math.round(v));
    else out[t.id] = Math.round(clamp(v, t.id === "wage" ? base * t.min * 0.95 : 0, Math.max(read(o, t.id), tidy(base * t.max))));
  });
  return out;
}
/** Put a package to them: they sign it, answer with their own, or say no. */
export function propose(state, offerId, terms) {
  const o = (state.pc.offers || []).find((x) => x.id === offerId);
  if (!o || o.dead || o.kind === "loan" || o.tries >= ROUNDS || !terms || typeof terms !== "object") return state;
  const ask = clean(state, o, terms);
  if (!Object.keys(ask).length) return state;
  const limit = limitOf(state, o), want = { ...o, ...ask }, cost = costOf(state, want).total, tries = o.tries + 1, last = tries >= ROUNDS;
  let n = { ...o, tries, open: o.open || Object.fromEntries(TERMS.map((t) => [t.id, read(o, t.id)])) };
  if (roleTooBig(state, o, ask)) n = { ...n, said: `They don't see you as a ${ROLES[ask.role].name.toLowerCase()} yet. The rest stays as it was.`, last: { ok: false } };
  else if (cost <= limit) n = { ...n, ...ask, said: last ? "They agree. That's their final word." : "They agree.", last: { ok: true } };
  else if (cost <= limit * 1.13) {
    // Their own numbers: every raise he asked for shrinks by the same share until it fits
    const fit = (k) => ({ ...o, ...Object.fromEntries(Object.entries(ask).map(([id, v]) => {
      const was = read(o, id);
      if (typeof v !== "number" || id === "years" || id === "release" || v <= was) return [id, v];
      return [id, id === "raise" ? Math.floor((was + (v - was) * k) * 100) / 100 : Math.floor((was + (v - was) * k) / 50) * 50];
    })) });
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) costOf(state, fit((lo + hi) / 2)).total <= limit ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    const mine = fit(lo), worth = costOf(state, mine).total <= limit && Object.keys(ask).some((id) => read(mine, id) !== read(o, id));
    n = worth ? { ...n, ...Object.fromEntries(Object.keys(ask).map((id) => [id, read(mine, id)])), said: "Not all of it. These are the numbers they can live with.", last: { ok: true, counter: true } } : { ...n, said: "There's no room left for that.", last: { ok: false } };
  } else {
    n = { ...n, said: `Too much: that's about ${money(cost)} a season, and they won't go near it.`, last: { ok: false } };
    // Nobody waits for ever
    if (last && o.kind !== "free" && !(state.pc.mustSign && o.kind === "renew")) n = { ...n, dead: true, said: "They've walked away." };
  }
  return setPc(state, { offers: state.pc.offers.map((x) => (x.id === offerId ? n : x)) });
}

/** An offer becomes a contract. */
export const contractFrom = (state, o, season = state.currentSeason) => ({
  teamId: o.teamId, name: o.name, pos: kindOf(state.pc), wage: o.wage, until: season + o.years - (o.kind === "renew" && !state.pc.mustSign ? 0 : 1), role: o.role, goalBonus: o.goalBonus || 0, assistBonus: o.assistBonus || 0, cleanBonus: o.cleanBonus || 0, appBonus: o.appBonus || 0, winBonus: winPay(o),
  ...Object.fromEntries(NEW.map((k) => [k, o[k] || 0])), up: o.up || 0, down: o.down || 0, release: o.release || 0, signed: season, signedW: state.currentWeek, paid: {}, paidKeys: [],
});
/** The old contract goes into the drawer with what its clauses paid. */
export function closeContract(state) {
  const c = state.pc.contract, sum = paidSum(c);
  return c && sum ? setPc(state, { oldDeals: [{ name: c.name || myClub(state)?.name || "", from: c.signed, to: state.currentSeason, sum }, ...(state.pc.oldDeals || [])].slice(0, 12) }) : state;
}
export const paidSum = (c) => Object.values(c?.paid || {}).reduce((a, x) => a + (x.sum || 0), 0);

// ── Paid when earned ─────────────────────────────────────────────────────────
/** Into his account and into the ledger: entries = [{ id, n, each }] */
function pay(state, entries, why) {
  const c = state.pc.contract, inc = diff(state, "income"), list = entries.filter((e) => e.n > 0 && e.each > 0).map((e) => ({ ...e, sum: Math.round(e.n * e.each * inc) }));
  if (!c || !list.length) return { state, sum: 0, lines: [] };
  const paid = { ...(c.paid || {}) }, sum = list.reduce((a, e) => a + e.sum, 0);
  list.forEach((e) => (paid[e.id] = { n: (paid[e.id]?.n || 0) + e.n, sum: (paid[e.id]?.sum || 0) + e.sum }));
  const lines = list.map(({ id, n, sum: v }) => ({ id, n, sum: v }));
  return { state: setPc(state, { contract: { ...c, paid }, cash: state.pc.cash + sum, earned: (state.pc.earned || 0) + sum, clauseLog: [{ s: state.currentSeason, w: state.currentWeek, why, lines, sum }, ...(state.pc.clauseLog || [])].slice(0, 40) }), sum, lines };
}
/** After a match for his club that counts (friendlies pay nothing). `h`: finishHero().hero */
export function payMatch(state, h) {
  const c = state.pc.contract, st = h.stats || {}, kind = kindOf(state.pc), clean = h.them === 0 && h.minutes >= 60;
  if (!c || !h.played) return { state, sum: 0, lines: [] };
  return pay(state, [["goalBonus", st.goals || 0], ["hatBonus", (st.goals || 0) >= 3 ? 1 : 0], ["assistBonus", st.assists || 0], ["keyBonus", st.keyPasses || 0], ["cleanBonus", clean ? 1 : 0], ["saveBonus", st.saves || 0], ["penSaveBonus", st.penSaves || 0], ["ballBonus", st.won || 0], ["motmBonus", h.motm ? 1 : 0], ["winBonus", h.won ? 1 : 0], ["appBonus", 1]].filter(([id]) => clauseFits(id, kind)).map(([id, n]) => ({ id, n, each: read(c, id) })), `${h.us}-${h.them} against ${h.opponent || "them"}`);
}
/** A clause that can only be earned once for `key` (a title, a season seen out). */
export function payOnce(state, id, key, why, subject) {
  const c = state.pc.contract;
  if (!c || !read(c, id) || (c.paidKeys || []).includes(key)) return state;
  const r = pay(setPc(state, { contract: { ...c, paidKeys: [...(c.paidKeys || []), key].slice(-60) } }), [{ id, n: 1, each: read(c, id) }], why);
  return pcMail(r.state, { id: `pc_pay_${key}`, subject: `${subject}: ${money(r.sum)}`, body: `${why}. It's in your contract, and it's in your account: ${money(r.sum)}.`, type: "general" });
}
const TROPHY = { league: ["titleBonus", "Championship bonus"], cup: ["cupBonus", "Cup bonus"], europe: ["euroBonus", "European bonus"] };
/** New medals: a club trophy's key is "season|kind|club|name" (utils/playerTrophies.js). */
export function payTrophies(state, fresh) {
  let s = state;
  for (const h of fresh) {
    const [season, kind, clubId] = String(h.key).split("|"), c = s.pc.contract, t = TROPHY[kind];
    if (!t || !c || Number(season) < (c.signed || 0) || !(same(clubId, c.teamId) || (s.pc.loan && same(clubId, s.playerTeam)))) continue;
    s = payOnce(s, t[0], `tr_${h.key}`, h.name, t[1]);
  }
  return s;
}
/** The season is over: loyalty, and going up or staying up (`step`: divisions climbed, `level`: the one he played in). */
export function paySeason(state, season, { step, level }) {
  let s = payOnce(state, "loyalty", `loy_${season}`, `You saw out season ${season}`, "Loyalty bonus");
  if (!s.pc.loan && level && (step > 0 || (step === 0 && level === 1))) s = payOnce(s, "levelBonus", `lvl_${season}`, step > 0 ? "Promoted" : "Still in the top division", step > 0 ? "Promotion bonus" : "Survival bonus");
  return s;
}
/** The yearly raise, each summer the contract is still running. */
export function raiseNow(state) {
  const c = state.pc.contract;
  if (!c?.raise || (c.until || 0) < state.currentSeason || c.raised === state.currentSeason || (c.signed || 0) >= state.currentSeason) return state;
  const wage = Math.round((c.wage * (1 + c.raise)) / 50) * 50;
  return pcMail(setPc(state, { contract: { ...c, wage, raised: state.currentSeason } }), { id: `pc_raise_${state.currentSeason}`, subject: "Your yearly raise", body: `It's in your contract: +${Math.round(c.raise * 100)}%. From this week you earn ${money(wage)}.`, type: "general" });
}

// ── A new contract: what he has to show ──────────────────────────────────────
const NEED = { star: [55, 0.6, 6.9], key: [50, 0.5, 6.7], squad: [44, 0.32, 6.5], prospect: [40, 0.2, 6.4] };
/** Of the five things beside the manager's trust, how many have to be there. */
export const RENEW_OF = 4;
/** One set of numbers against the club's list. */
function judge(state, line, past, part = 1) {
  const pc = state.pc, c = pc.contract || {}, me = myPlayer(state), kind = kindOf(pc), len = getSeasonLength(state), role = NEED[c.role] ? c.role : "squad", [trust, share, rate] = NEED[role], hard = diff(state, "squeeze"), strength = clubStrength(state, c.teamId ?? state.playerTeam);
  const needs = [], add = (id, icon, label, have, need, show = String) => needs.push({ id, icon, label, have, need, text: `${show(have)} / ${show(need)}`, share: clamp(have / Math.max(0.01, need), 0, 1), met: have >= need });
  const apps = Math.max(4, Math.round(len * share * part)), one = (v) => v.toFixed(1), level = Math.max(45, strength - 4 - ((me?.age || 20) <= 21 ? 4 : 0)), r = Math.round((rate + hard) * 10) / 10;
  add("trust", "person", `The manager's trust at ${Math.round(trust + hard * 40)}`, Math.floor(pc.manager), Math.round(trust + hard * 40));
  add("apps", "shirt", part < 1 ? `Play ${apps} matches for them this season` : `Play ${apps} matches in the season`, line.apps || 0, apps);
  if (DEFENDS.has(kind)) {
    const n = Math.max(1, Math.round(apps * 0.2 * (1 + hard)));
    add("clean", "shield-checkmark", `Keep ${n} clean sheet${n === 1 ? "" : "s"}`, line.cleanSheets || 0, n);
  } else {
    const n = Math.max(1, Math.round(apps * ((G90[kind] || 0) + (A90[kind] || 0)) * 1.1 * (1 + hard)));
    add("goals", "football", `${n} goal${n === 1 ? "" : "s"} and assists together`, (line.goals || 0) + (line.assists || 0), n);
  }
  add("rating", "stats-chart", `Average rating of ${one(r)}`, Math.floor((line.rating || 0) * 10 + 1e-6) / 10, r, one);
  add("form", "pulse", `Form of ${one(r)} over your last five`, Math.floor(form(pc) * 10 + 1e-6) / 10, r, one);
  add("level", "star", `At least ${level} overall`, overallOf(pc), level);
  needs[0].must = true;
  const met = needs.slice(1).filter((n) => n.met).length;
  return { needs, met, past, trust: needs[0].met, ok: needs[0].met && met >= RENEW_OF, score: (needs[0].met ? 1 : 0) + met };
}
/**
 * What the club wants to see before it offers him another contract:
 * { needs, met, ok, past, left, open, opens, wait, soon, fresh }
 *   past    last season's numbers still count (until half of this one is
 *           played, if they're the better ones)
 *   open    he may ask: the last year of his contract has begun; before that
 *           `opens` is the season it does and `wait` how many weeks that is
 *   soon    the club won't come by itself yet; it does so from the third part
 *           of the last season but one, unless he has only just signed (fresh)
 * What he did for another club this season doesn't count: with a club he
 * joined during it, the list asks for that much less.
 */
export function renewState(state) {
  const pc = state.pc, c = pc.contract || {}, len = getSeasonLength(state), last = pc.seasons?.[0], now = judge(state, hereLine(state), false, shareHere(state));
  const old = last && last.season === state.currentSeason - 1 && same(last.teamId, state.playerTeam) && state.currentWeek <= len / 2 ? judge(state, spellsOf(state, last.season).pop()?.line || last.line, true, pc.clubs?.[0]?.from === last.season ? clamp(1 - ((pc.clubs[0].fromW || 1) - 1) / (last.weeks || len), 0.1, 1) : 1) : null, v = old && old.score > now.score ? old : now;
  const left = (c.until || 0) - state.currentSeason, open = left <= 0, fresh = weeksSince(state, dealOf(pc)) < len / 2;
  return { ...v, left, open, opens: c.until || state.currentSeason, wait: open ? 0 : left * len - state.currentWeek + 1, fresh, soon: left <= 1 && (fresh || state.currentWeek <= len * 0.3) };
}
/** Is the club ready to put a new deal in front of him this week? */
export function renewReady(state) {
  const v = renewState(state), asked = state.pc.request === "renew";
  return !state.pc.loan && v.ok && ((asked && v.open) || (v.left <= 1 && !v.soon));
}

// ── The ink has to dry ───────────────────────────────────────────────────────
/** For this many weeks after signing anything he can't ask to leave, for good or on loan. */
export const SETTLE_WEEKS = 5;
/** When he last signed: { s, w } (careers from before this was kept: the date on his contract). */
export const dealOf = (pc) => pc.deal || { s: pc.contract?.signed || pc.started?.season || 1, w: pc.contract?.signedW || 1 };
/** Weeks until he may ask to leave again (0: he may). */
export const settleLeft = (state) => Math.max(0, SETTLE_WEEKS - weeksSince(state, dealOf(state.pc)));
/** Why he can't ask for this now, or null: { id, weeks?, short, text }. kind: "transfer" | "loan" | "renew" */
export function requestBlock(state, kind) {
  const pc = state.pc, n = (v) => `${v} week${v === 1 ? "" : "s"}`;
  if (pc.loan) return { id: "loan", short: "On loan", text: "You're on loan: finish the season first." };
  if (pc.mustSign || pc.returnTo) return { id: "between", short: "Not now", text: "First settle where you play next." };
  if (kind === "renew") {
    const v = renewState(state);
    return v.open ? null : { id: "early", weeks: v.wait, short: `From season ${v.opens}`, text: `You can ask once a year or less is left on your contract: from the start of season ${v.opens}, in ${n(v.wait)}. The club may come to you sooner.` };
  }
  const left = settleLeft(state);
  return left ? { id: "fresh", weeks: left, short: `In ${n(left)}`, text: `You have only just signed. You can ask to leave, for good or on loan, in ${n(left)}.` } : null;
}
