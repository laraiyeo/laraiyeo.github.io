/**
 * finance.js — borrowing, grants and the treasurer's view of the books.
 *
 *   Loans: a bank with three products (and a pricey quick lender). Weekly
 *   repayments come out of the weekly bills; clear early for the principal
 *   left plus a small fee. The Financial Manager negotiates the rate down.
 *   Grants: applications need a long-term ground plan, have a cooldown and
 *   answer two weeks later. The panel likes clubs that do community work
 *   and have a clear need (grading shortfalls).
 */
import { moneyScale, niceMoney, myTeam, absWeek, hash01 } from "./clubScale";
import { staffStars, formatMoney } from "./clubSystems";
import { budgetIndex } from "./budgets";
import { gradingStatus } from "./grading";
import { groundEffects } from "./groundBuilder";

export const LOAN_PRODUCTS = [
  { id: "small", name: "Small loan", base: 3_000_000, weeks: 52, rate: 0.09, desc: "For something on the site: floodlights, a kiosk, more staff." },
  { id: "building", name: "Building loan", base: 10_000_000, weeks: 104, rate: 0.18, desc: "For a stand, or a roof over one." },
  { id: "big", name: "Development loan", base: 25_000_000, weeks: 156, rate: 0.27, minRep: 70, desc: "A big project. The bank wants a well-known club." },
  { id: "quick", name: "Quick lender", base: 1_500_000, weeks: 52, rate: 0.25, quick: true, desc: "Money this week, no questions. Expensive." },
];

export const GROUND_PLANS = [
  { id: "none", name: "No plan", desc: "Grant panels turn down clubs without a plan." },
  { id: "steady", name: "Steady improvement", desc: "Keep the ground graded and tidy. Modest grants." },
  { id: "expand", name: "Expand the ground", desc: "More seats and cover over three seasons. Bigger grants for capacity work." },
  { id: "community", name: "Community hub", desc: "Open the ground to the town all week. Community grants come easier." },
];

export const GRANTS = [
  { id: "ground", name: "Ground improvement grant", icon: "construct", base: [1_500_000, 6_000_000], cooldown: 14, resultWeeks: 2, needs: "plan", desc: "From the national stadium fund. Needs a 3-year ground plan; bigger when the ground is short of grading." },
  { id: "community", name: "Community facilities grant", icon: "heart", base: [400_000, 1_800_000], cooldown: 10, resultWeeks: 2, needs: "community", desc: "For clubs that do real work in the town. Community budget and buildings count." },
  { id: "pitch", name: "Pitch improvement grant", icon: "leaf", base: [300_000, 1_200_000], cooldown: 20, resultWeeks: 2, desc: "Drainage, kit and surfaces." },
];
export const getGrant = (id) => GRANTS.find((g) => g.id === id);

const rateMult = (state) => 1 - staffStars(state.staff?.financialManager?.rating || 0) * 0.04;

/** Weekly turnover (last report's income), used for the lending limit. */
const turnover = (state) => Math.max(0, state.weeklyReport?.income?.total || 0);

export function debt(state) {
  return (state.loans || []).reduce((s, l) => s + l.weekly * l.weeksLeft, 0);
}

/** How much the bank will lend in total right now. */
export function lendingLimit(state) {
  const rep = myTeam(state)?.reputation ?? 60;
  const base = 30_000_000 * moneyScale(state) * (0.6 + rep / 150);
  const fromTurnover = turnover(state) * 20;
  return niceMoney(Math.max(base, fromTurnover));
}

/** Terms for a product right now (or why not). */
export function loanTerms(state, id) {
  const p = LOAN_PRODUCTS.find((x) => x.id === id);
  const rep = myTeam(state)?.reputation ?? 60;
  const principal = niceMoney(p.base * moneyScale(state));
  const rate = p.quick ? p.rate : p.rate * rateMult(state);
  const total = Math.round(principal * (1 + rate));
  const weekly = Math.round(total / p.weeks);
  let blocked = null;
  if (p.minRep && rep < p.minRep) blocked = "The bank only does these for well-known clubs";
  else if (!p.quick && debt(state) + total > lendingLimit(state)) blocked = "More than the bank will lend the club";
  else if ((state.loans || []).filter((l) => l.product === id).length >= (id === "small" ? 2 : 1)) blocked = "You already have one of these";
  return { ...p, principal, total, weekly, rateShown: Math.round(rate * 1000) / 10, blocked };
}

export function takeLoan(state, id, pay) {
  const t = loanTerms(state, id);
  if (t.blocked) return state;
  const loan = { id: `loan_${id}_${Date.now() % 1e7}`, product: id, name: t.name, principal: t.principal, total: t.total, weekly: t.weekly, weeksLeft: t.weeks, weeks: t.weeks, taken: { season: state.currentSeason, week: state.currentWeek } };
  return pay({ ...state, loans: [...(state.loans || []), loan] }, t.principal, "loan", `${t.name} from the bank (${t.weeks} weeks at ${t.weekly}/wk)`);
}

/** Clear a loan: principal still owed plus 2%. */
export function settleAmount(loan) {
  const left = loan.weekly * loan.weeksLeft;
  const principalLeft = left * (loan.principal / loan.total);
  return Math.round(principalLeft * 1.02);
}

export function repayLoan(state, loanId, pay) {
  const l = (state.loans || []).find((x) => x.id === loanId);
  if (!l) return state;
  const amt = settleAmount(l);
  if ((myTeam(state)?.budget || 0) < amt) return state;
  return pay({ ...state, loans: state.loans.filter((x) => x.id !== loanId) }, -amt, "loan", `Cleared the ${l.name} early (saved ${l.weekly * l.weeksLeft - amt} interest)`);
}

/** Weekly repayments. Returns { state, total }. */
export function payLoans(state, pay) {
  let s = state;
  let total = 0;
  const loans = [];
  (s.loans || []).forEach((l) => {
    if (l.weeksLeft <= 0) return;
    total += l.weekly;
    if (l.weeksLeft - 1 > 0) loans.push({ ...l, weeksLeft: l.weeksLeft - 1 });
  });
  s = { ...s, loans };
  if (total) s = pay(s, -total, "loan", `Loan repayments (week ${s.currentWeek})`);
  return { state: s, total };
}

/** Chance and expected size of a grant right now, with the reasons. */
export function grantOdds(state, id) {
  const g = getGrant(id);
  const reasons = [];
  let chance = 0.35;
  const plan = state.groundPlan || "none";
  const community = budgetIndex(state, "community");
  const ge = groundEffects(state.ground);
  const rep = myTeam(state)?.reputation ?? 60;
  if (g.needs === "plan") {
    if (plan === "none") return { chance: 0.03, lo: 0, hi: 0, reasons: ["The panel wants a 3-year ground plan first"] };
    chance += plan === "expand" ? 0.15 : 0.08;
    reasons.push(`Ground plan: ${GROUND_PLANS.find((p) => p.id === plan)?.name}`);
  }
  if (g.needs === "community" || id === "ground") {
    chance += community * 0.08 + (plan === "community" ? 0.12 : 0);
    if (community) reasons.push("Community budget");
    if (ge.mood.families > 4) (chance += 0.05), reasons.push("Community buildings");
  }
  let size = 1;
  if (id === "ground") {
    const gs = gradingStatus(state);
    const short = (gs.up?.short || 0) + gs.stay.short;
    if (short) (chance += 0.12), (size += short * 0.12), reasons.push(`Clear need: ${short} grading shortfall${short > 1 ? "s" : ""}`);
  }
  if (id === "pitch") {
    const c = state.pitch?.condition ?? 60;
    if (c < 50) (chance += 0.2), reasons.push("Pitch in poor shape");
  }
  const lastTurned = state.grants?.history?.filter((h) => h.id === id && !h.awarded).length || 0;
  if (lastTurned) (chance += 0.05 * Math.min(2, lastTurned)), reasons.push("They remember your last application");
  chance += (70 - rep) / 300; // smaller clubs are favoured
  const k = moneyScale(state) * size;
  return { chance: Math.max(0.05, Math.min(0.92, chance)), lo: niceMoney(g.base[0] * k), hi: niceMoney(g.base[1] * k), reasons };
}

export function grantBlocked(state, id) {
  const gr = state.grants || {};
  const until = gr.cooldowns?.[id] || 0;
  if (absWeek(state) < until) return `Too soon after last time (again in ${until - absWeek(state)} weeks)`;
  if ((gr.pending || []).some((p) => p.id === id)) return "Application in — waiting to hear";
  return null;
}

export function applyGrant(state, id) {
  if (grantBlocked(state, id)) return state;
  const g = getGrant(id);
  const gr = state.grants || { pending: [], history: [], cooldowns: {} };
  const app = { id, appliedSeason: state.currentSeason, appliedWeek: state.currentWeek, due: absWeek(state) + g.resultWeeks };
  return { ...state, grants: { ...gr, pending: [...(gr.pending || []), app], cooldowns: { ...(gr.cooldowns || {}), [id]: absWeek(state) + g.cooldown } } };
}

/** Decide applications that are due. Returns { state, decided: [{id, awarded, amount, reasons}] }. */
export function decideGrants(state, pay) {
  const gr = state.grants;
  if (!gr?.pending?.length) return { state, decided: [] };
  let s = state;
  const decided = [];
  const pending = [];
  gr.pending.forEach((app) => {
    if (absWeek(s) < app.due) return pending.push(app);
    const odds = grantOdds(s, app.id);
    const roll = hash01(`${app.id}_${app.appliedSeason}_${app.appliedWeek}`);
    const awarded = roll < odds.chance;
    const amount = awarded ? niceMoney(odds.lo + (odds.hi - odds.lo) * hash01(`${app.id}_amt_${app.appliedWeek}`)) : 0;
    if (awarded) s = pay(s, amount, "grant", `${getGrant(app.id).name} awarded`);
    decided.push({ id: app.id, awarded, amount, reasons: odds.reasons });
  });
  const history = [...(gr.history || []), ...decided.map((d) => ({ ...d, season: s.currentSeason, week: s.currentWeek }))].slice(-20);
  return { state: { ...s, grants: { ...(s.grants || gr), pending, history } }, decided };
}

/**
 * "A usual week" from the ledger: average income and spending per category
 * over the last N weeks, building work aside (Local Hero's treasurer card).
 */
export function usualWeek(state, n = 8) {
  const now = absWeek(state);
  const recent = (state.finances || []).filter((f) => f.season != null && now - ((f.season || 1) * 60 + (f.week || 1)) < n && now - ((f.season || 1) * 60 + (f.week || 1)) >= 0);
  const weeks = Math.max(1, Math.min(n, new Set(recent.map((f) => `${f.season}_${f.week}`)).size));
  const groups = {
    matchday: "Matchday", sponsor: "Sponsors", income: "Weekly income", events: "Events", grant: "Grants", transfer_out: "Player sales",
    wage: "Wages", staff: "Staff", upkeep: "Running the ground", budgets: "Budgets", loan: "Loans", bonus: "Win bonuses", matchcost: "Matchday costs", facility: "Building", construction: "Building", transfer_in: "Signings",
  };
  const byGroup = {};
  recent.forEach((f) => {
    if (f.type === "construction" || f.type === "facility" || f.type === "loan" && f.amount > 0) return;
    const g = groups[f.type] || "Other";
    byGroup[g] = (byGroup[g] || 0) + f.amount;
  });
  const lines = Object.entries(byGroup).map(([label, amount]) => ({ label, amount: Math.round(amount / weeks) })).sort((a, b) => b.amount - a.amount);
  const inn = lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
  const out = lines.filter((l) => l.amount < 0).reduce((s, l) => s + l.amount, 0);
  return { weeks, lines, in: inn, out, net: inn + out };
}

/** Treasurer's one-liner. */
export function treasurerSentence(state) {
  const u = usualWeek(state);
  const fm = state.staff?.financialManager;
  const who = fm ? fm.name.split(" ")[0] : "Nobody";
  const owed = debt(state);
  if (!fm) return `No financial manager: nobody is watching the books. In a usual week the club ${u.net >= 0 ? "clears" : "loses"} about ${formatMoney(Math.abs(u.net))}.`;
  const stars = staffStars(fm.rating);
  const slips = Math.max(0, 8 - stars * 2);
  return `${who}: "We ${u.net >= 0 ? "clear" : "lose"} about ${formatMoney(Math.abs(u.net))} a week${owed ? `, with ${formatMoney(owed)} still owed to the bank` : ", nothing owed"}." Saves ${stars * 4}% on borrowing; slip-ups about ${slips} times a season.`;
}
