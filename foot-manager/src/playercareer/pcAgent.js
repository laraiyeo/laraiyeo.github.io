/**
 * pcAgent.js — the agent's desk: contract offers, new deals, loans, transfer
 * requests, the club he dreams of, and sponsors. He never decides who the club
 * signs: only where he plays himself, and for how much.
 */
import { AGENT, SPONSOR, SPONSORS } from "./pcData";
import { clamp, form, hasPerk, money, myClub, myPlayer, overallOf, pcMail, post, roll } from "./pcCore";
import { clubDirectory, filterClubs } from "../utils/changeClub";
import { squadRating } from "../utils/world";
import { aiTransferWindow } from "../utils/aiTransfers";
import { getSeasonLength } from "../utils/weekFlow";
import { playerWage } from "../utils/customSquad";
import { aimState } from "./pcAim";
import { crowdOf, mediaRate } from "./pcGrowth";
import { sponsorWant } from "./pcPeople";
import { careerTotals, kindOf } from "./pcCore";
import { diff } from "../utils/difficulty";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
export const ROLES = { star: { name: "Star player", text: "The team is built around you" }, key: { name: "Key player", text: "Starts when fit" }, squad: { name: "Squad player", text: "Rotation: some starts, some benches" }, prospect: { name: "Prospect", text: "Minutes have to be earned" } };

export const clubStrength = (state, teamId = state.playerTeam) => {
  const t = (state.teams || []).find((x) => same(x.id, teamId) && !x.guest);
  return Math.round(t ? squadRating(t) : state.world?.teams?.[String(teamId)]?.rating || 65);
};
export const windowOpen = (state) => aiTransferWindow(state.currentWeek, state.currentSeason);

/** What a club of that strength pays a week. */
export function wageAt(state, strength, role = "squad") {
  const me = myPlayer(state), base = playerWage({ overall: overallOf(state.pc), age: Math.max(21, me?.age || 21) });
  return Math.max(500, Math.round((base * Math.pow(strength / 74, 2.4) * { star: 1.3, key: 1.1, squad: 0.9, prospect: 0.65 }[role] * (1 + Math.min(0.3, Math.log10(Math.max(1, state.pc.followers / 100000)) * 0.08))) / 50) * 50);
}
const roleAt = (ovr, strength, age) => (ovr >= strength + 4 ? "star" : ovr >= strength + 0.5 ? "key" : age <= 20 && ovr < strength - 3 ? "prospect" : "squad");
const stamp = (state) => state.currentSeason * 100 + state.currentWeek;

const DEFENDS = new Set(["GK", "CB", "FB", "CDM"]);
/** A club's offer: { id, kind, teamId, …, wage, years, role, fee, signing, goalBonus, release, tries, until } */
export function offerFrom(state, c, kind) {
  const me = myPlayer(state), ovr = overallOf(state.pc), role = kind === "loan" ? (ovr >= c.strength ? "key" : "squad") : roleAt(ovr, c.strength, me?.age || 20), wage = wageAt(state, c.strength, role), key = `${stamp(state)}|${c.teamId}`;
  const now = state.pc.contract?.wage || 0, w = kind === "loan" ? now : Math.max(wage, kind === "transfer" ? Math.round((now * 1.05) / 50) * 50 : 0);
  return {
    id: `of_${key}_${kind}`, kind, teamId: c.teamId, name: c.name, color: c.color, logo: c.logo, league: c.league, country: c.country, flag: c.flag, foreign: !!c.foreign, strength: c.strength, position: c.position, of: c.of, role, wage: w,
    years: kind === "loan" ? 0 : clamp(Math.round(2 + roll(key, "y") * 3 - ((me?.age || 20) > 31 ? 2 : 0)), 1, 5), fee: kind === "transfer" ? Math.round(((me?.value || 1e6) * (0.9 + roll(key, "f") * 0.5)) / 50000) * 50000 : 0, signing: kind === "loan" ? 0 : Math.round((w * (3 + roll(key, "s") * 5)) / 100) * 100,
    goalBonus: Math.round((w * 0.25) / 50) * 50, assistBonus: Math.round((w * 0.15) / 50) * 50, cleanBonus: DEFENDS.has(kindOf(state.pc)) ? Math.round((w * 0.2) / 50) * 50 : 0, appBonus: 0, up: kind === "loan" ? 0 : 0.2, down: kind === "loan" ? 0 : 0.2, release: 0, tries: 0, until: stamp(state) + (kind === "free" ? 99 : 2),
  };
}

const allClubs = (state) => filterClubs(clubDirectory(state), {});
/** Clubs that would take him, best first, as far as his agent's phone reaches. */
export function interested(state, { loan = false, free = false } = {}) {
  const pc = state.pc, me = myPlayer(state), ovr = overallOf(pc), a = AGENT[pc.agent] || AGENT.uncle, home = clubStrength(state), promise = me?.age <= 21 ? Math.min(4, Math.max(0, pc.ceiling - ovr) * 0.16) : 0, worth = ovr + promise + clamp((form(pc) - 6.8) * 2, -2, 3);
  return allClubs(state).filter((c) => {
    if ((pc.refused || []).some((r) => same(r.teamId, c.teamId) && r.season === state.currentSeason)) return false;
    if (loan) return c.strength <= ovr + 2 && c.strength >= ovr - 9;
    if (c.strength > a.reach + 2) return false;
    return worth >= c.strength - 3.5 && c.strength >= Math.min(home - (free ? 12 : 2), ovr - (free ? 10 : 6));
  }).sort((x, y) => y.strength - x.strength);
}

/** The week's post: new offers, old ones withdrawn. */
export function offersWeek(state) {
  let pc = state.pc, s = state;
  const now = stamp(state), key = `${now}|${pc.heroId}`, me = myPlayer(state), a = AGENT[pc.agent] || AGENT.uncle;
  if (!me) return state;
  let offers = (pc.offers || []).filter((o) => o.until >= now);
  const add = (o, subject, body) => {
    if (offers.some((x) => same(x.teamId, o.teamId) && x.kind === o.kind)) return;
    offers = [o, ...offers];
    s = pcMail(s, { id: `pc_${o.id}`, subject, body, type: "transfer", data: { pcOffer: o.id } });
  };
  const left = (pc.contract?.until || 0) - state.currentSeason, len = getSeasonLength(state);
  if (windowOpen(state) && !pc.loan) {
    const heat = (0.2 + a.skill * 0.06 + clamp((form(pc) - 6.8) * 0.18, -0.1, 0.25) + (left <= 1 ? 0.15 : 0)) * (pc.request === "transfer" ? 2.4 : 1) * (pc.signedAt === state.currentSeason ? 0.25 : 1);
    const list = interested(state);
    if (roll(key, "offer") < heat && list.length) {
      // (usually one of the better ones)
      const c = list[Math.floor(Math.pow(roll(key, "who"), 1.7) * list.length)];
      const o = offerFrom(s, c, "transfer");
      add(o, `${c.name} make an offer`, `${a.name}: "${c.name} (${c.league}) have agreed a fee of ${money(o.fee)} with the club. ${money(o.wage)} a week, ${o.years} year${o.years === 1 ? "" : "s"}, ${ROLES[o.role].name.toLowerCase()}. Your call."`);
    }
    const few = (pc.log || []).slice(0, 8).filter((l) => l.started).length < 3 && (pc.log || []).length >= 4;
    if (pc.request === "loan" || (me.age <= 22 && few && roll(key, "loan") < 0.3)) {
      const l = interested(state, { loan: true }), c = l[Math.floor(roll(key, "lw") * Math.min(l.length, 24))];
      if (c && roll(key, "lo") < 0.7) add(offerFrom(s, c, "loan"), `Loan: ${c.name} want you for the season`, `${a.name}: "${c.name} would play you every week until the summer. Your wages stay as they are. It could be what you need."`);
    }
  }
  // His own club: a new deal before the old one runs out
  if (!pc.loan && ((left <= 1 && state.currentWeek > len * 0.3) || pc.request === "renew") && !offers.some((o) => o.kind === "renew") && !(pc.refused || []).some((r) => r.renew === state.currentSeason && pc.request !== "renew") && roll(key, "renew") < (pc.manager - 30) / 45) {
    const club = myClub(state), o = offerFrom(s, { teamId: club.id, name: club.name, color: club.teamColor, logo: club.teamLogoUrl, league: state.leagueData?.leagueName, country: state.leagueData?.country, strength: clubStrength(state) }, "renew");
    o.wage = Math.max(o.wage, Math.round((pc.contract.wage * 1.08) / 50) * 50);
    o.until = now + 8;
    add(o, "A new contract", `${a.name}: "The club want to extend: ${money(o.wage)} a week for ${o.years} year${o.years === 1 ? "" : "s"}. We can ask for more, but they won't play that game for ever."`);
    s = setPc(s, { request: pc.request === "renew" ? null : pc.request });
  }
  return aimOffer(setPc(s, { offers: offers.slice(0, 8) }));
}
/** The club he dreams of: everything it asked for is there and the window is open, so the offer comes. */
export function aimOffer(state) {
  const aim = aimState(state), pc = state.pc, me = myPlayer(state);
  if (!aim || !me || pc.loan) return state;
  let s = state;
  const a = AGENT[pc.agent] || AGENT.uncle, refused = (pc.refused || []).some((r) => same(r.teamId, aim.teamId) && r.season === state.currentSeason);
  // (word gets round the week he has done it all)
  if (aim.all && !pc.aim.told) {
    s = setPc(s, { aim: { ...pc.aim, told: true } });
    s = setPc(s, post(s.pc, s, a.name, `${aim.name} have seen all they wanted to see. ${aim.win.open ? "Expect a call." : `When the ${aim.win.name.toLowerCase()} window opens, they'll call.`}`, "good"));
  } else if (!aim.all && pc.aim.told) s = setPc(s, { aim: { ...pc.aim, told: false } });
  if (!aim.all || !aim.win.open || refused || (s.pc.offers || []).some((o) => same(o.teamId, aim.teamId))) return s;
  const o = { ...offerFrom(s, aim, "transfer"), dream: true, until: stamp(state) + 4 };
  s = pcMail(s, { id: `pc_${o.id}`, subject: `${aim.name} have called`, body: `${a.name}: "This is the one. ${aim.name} have agreed a fee of ${money(o.fee)}. ${money(o.wage)} a week, ${o.years} year${o.years === 1 ? "" : "s"}, ${ROLES[o.role].name.toLowerCase()}. You did everything they asked for. It's under Career, Contract."`, type: "transfer", data: { pcOffer: o.id } });
  return setPc(s, { offers: [o, ...(s.pc.offers || [])].slice(0, 8) });
}

/** Out of contract: he has to sign somewhere before the season can go on. */
export function freeAgentOffers(state) {
  const list = interested(state, { free: true }), a = AGENT[state.pc.agent] || AGENT.uncle, n = 2 + a.skill, out = [], club = myClub(state), key = `${state.currentSeason}|free`;
  const step = Math.max(1, Math.floor(Math.min(list.length, 30) / n));
  for (let i = 0; i < n && list[i * step]; i++) out.push({ ...offerFrom(state, list[i * step], "free"), id: `of_${key}_${i}` });
  const o = offerFrom(state, { teamId: club.id, name: club.name, color: club.teamColor, logo: club.teamLogoUrl, league: state.leagueData?.leagueName, country: state.leagueData?.country, strength: clubStrength(state) }, "renew");
  out.push({ ...o, id: `of_${key}_own`, years: 1, until: stamp(state) + 99, signing: 0, ...(state.pc.manager < 35 ? { role: "squad", wage: Math.round((o.wage * 0.8) / 50) * 50 } : {}) });
  return setPc(state, { offers: out, mustSign: true });
}

export const ASKS = [{ id: "wage", label: "Higher wage", icon: "cash" }, { id: "signing", label: "Signing bonus", icon: "gift" }, { id: "bonus", label: "Performance bonuses", icon: "football" }, { id: "apps", label: "Pay per match", icon: "shirt" }, { id: "role", label: "Bigger role", icon: "star" }, { id: "release", label: "Release clause", icon: "exit" }];
const UP = { prospect: "squad", squad: "key", key: "star" };
export const askOdds = (state, o) => clamp(0.52 + (AGENT[state.pc.agent]?.skill || 0) * 0.09 + clamp((form(state.pc) - 6.8) * 0.15, -0.1, 0.15) + (state.pc.request === "transfer" ? -0.08 : 0) - o.tries * 0.17, 0.05, 0.92);
/** The agent asks for more. Push too often and they walk away. */
export function haggle(state, offerId, what) {
  const o = (state.pc.offers || []).find((x) => x.id === offerId);
  if (!o || o.dead || o.kind === "loan") return state;
  if (what === "role" && !UP[o.role]) return state;
  const ok = roll(o.id, what, o.tries, state.pc.heroId) < askOdds(state, o), n = { ...o, tries: o.tries + 1 };
  if (ok) {
    if (what === "wage") n.wage = Math.round((o.wage * 1.12) / 50) * 50;
    if (what === "signing") n.signing = Math.round((o.signing * 1.5 + o.wage * 2) / 100) * 100;
    if (what === "bonus") Object.assign(n, { goalBonus: Math.round((o.goalBonus * 1.5) / 50) * 50, assistBonus: Math.round(((o.assistBonus || 0) * 1.5) / 50) * 50, cleanBonus: Math.round(((o.cleanBonus || 0) * 1.5) / 50) * 50 });
    if (what === "apps") n.appBonus = Math.max(100, Math.round((o.wage * 0.12 + (o.appBonus || 0)) / 50) * 50);
    if (what === "role") n.role = UP[o.role];
    if (what === "release") n.release = Math.round(((myPlayer(state)?.value || 1e6) * 1.6) / 100000) * 100000;
    n.said = "They agreed.";
  } else {
    n.said = n.tries >= 3 ? "That's their final word." : "They said no to that one.";
    if (n.tries >= 4 && o.kind !== "free" && !(state.pc.mustSign && o.kind === "renew")) n.dead = true, (n.said = "They've walked away.");
  }
  n.last = { what, ok };
  return setPc(state, { offers: state.pc.offers.map((x) => (x.id === offerId ? n : x)) });
}
export function refuse(state, offerId) {
  const o = (state.pc.offers || []).find((x) => x.id === offerId);
  if (!o || state.pc.mustSign) return state;
  return setPc(state, { offers: state.pc.offers.filter((x) => x.id !== offerId), refused: [...(state.pc.refused || []).slice(-20), o.kind === "renew" ? { renew: state.currentSeason, season: state.currentSeason } : { teamId: o.teamId, season: state.currentSeason }] });
}
export const contractFrom = (state, o, season = state.currentSeason) => ({ teamId: o.teamId, wage: o.wage, until: season + o.years - (o.kind === "renew" && !state.pc.mustSign ? 0 : 1), role: o.role, goalBonus: o.goalBonus, assistBonus: o.assistBonus || 0, cleanBonus: o.cleanBonus || 0, appBonus: o.appBonus || 0, up: o.up || 0, down: o.down || 0, release: o.release || 0, signed: season });

/** "transfer" | "loan" | "renew" | null */
export function request(state, kind) {
  let s = setPc(state, { request: kind });
  if (kind === "transfer" && state.pc.request !== "transfer") s = setPc(s, { manager: clamp(s.pc.manager - 7 * diff(state, "trustDown"), 0, 100), crowd: clamp(crowdOf(s.pc) - 9, 0, 100), feed: post(s.pc, s, "Sports pages", `${s.pc.short} wants out: the agent has handed in a transfer request.`, "bad").feed });
  return s;
}
export const setAim = (state, club) => setPc(state, { aim: club ? { teamId: club.teamId, name: club.name, color: club.color, logo: club.logo, strength: club.strength, league: club.league, since: state.currentSeason } : null });
export function changeAgent(state, id) {
  const a = AGENT[id], pc = state.pc;
  if (!a || pc.agent === id || pc.cash < a.fee || overallOf(pc) < a.need) return state;
  return setPc(state, { agent: id, cash: pc.cash - a.fee, feed: post(pc, state, a.name, `Delighted to be working with ${pc.short}.`, "good").feed });
}

// ── Sponsors ─────────────────────────────────────────────────────────────────
export const MAX_SPONSORS = 4;
export const sponsorPay = (state, sp) => Math.round((sp.pay * (AGENT[state.pc.agent]?.sponsor || 1) * (hasPerk(state.pc, "fanfav") ? 1.25 : 1) * mediaRate(state.pc) * clamp(Math.sqrt(state.pc.followers / Math.max(3000, sp.need)), 0.8, 2.2) * diff(state, "income")) / 10) * 10;
export function sponsorsWeek(state) {
  let pc = state.pc, s = state;
  const key = `${stamp(state)}|sp`;
  const run = (pc.sponsors || []).map((x) => ({ ...x, weeks: x.weeks - 1 })), over = run.filter((x) => x.weeks <= 0), live = run.filter((x) => x.weeks > 0);
  if (over.length) s = setPc(s, post(s.pc, s, "Agent", `The deal with ${over.map((x) => x.name).join(" and ")} has run its course.`, "info"));
  let offers = (pc.sponsorOffers || []).filter((x) => x.until >= stamp(state));
  if (roll(key) < 0.24 && offers.length < 2) {
    const c = SPONSORS.filter((x) => pc.followers >= x.need && !live.some((l) => l.id === x.id || (x.boots && l.boots) || (l.type === x.type && x.type !== "local")) && !offers.some((o) => o.id === x.id)).sort((a, b) => b.need - a.need), sp = c[Math.floor(Math.pow(roll(key, "w"), 1.6) * c.length)];
    if (sp) {
      offers = [{ id: sp.id, name: sp.name, icon: sp.icon, type: sp.type, boots: !!sp.boots, pay: sponsorPay(state, sp), weeks: sp.weeks, until: stamp(state) + 4 }, ...offers];
      s = pcMail(s, { id: `pc_sp_${key}_${sp.id}`, subject: `${sp.name} want your face`, body: `${sp.name} offer ${money(offers[0].pay)} a week for ${sp.weeks} weeks.${sp.boots ? " A boot deal: your own signature boot comes with it." : ""} Answer them under Life → Sponsors.`, type: "sponsor" });
    }
  }
  return setPc(s, { sponsors: live, sponsorOffers: offers });
}
export function answerSponsor(state, id, yes) {
  const pc = state.pc, o = (pc.sponsorOffers || []).find((x) => x.id === id);
  if (!o) return state;
  const rest = pc.sponsorOffers.filter((x) => x.id !== id);
  if (!yes || pc.sponsors.length >= MAX_SPONSORS) return setPc(state, { sponsorOffers: yes ? pc.sponsorOffers : rest });
  return setPc(state, { sponsorOffers: rest, sponsors: [...pc.sponsors, { ...SPONSOR[id], pay: o.pay, weeks: o.weeks, need: undefined, want: sponsorWant(state, o, careerTotals(state)) }], ...(o.boots ? { boots: "signature", bootsOwned: [...new Set([...pc.bootsOwned, "signature"])] } : {}), feed: post(pc, state, o.name, `Welcome to the family, ${pc.short}!`, "good").feed });
}
