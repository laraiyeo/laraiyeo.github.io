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
import { staffMember, staffRating } from "./staffRelativity";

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

const rateMult = (state) => 1 - staffStars(staffRating(state, "financialManager")) * 0.04;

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

/** Weeks a "usual week" averages over — the Finances screen and the Club Office both use it. */
export const USUAL_WEEK_SPAN = 10;

/**
 * "A usual week" in the treasurer's shape (Club Office Money tab, mailbox,
 * monthly note): the very same figures as the Finances screen's card — it is
 * weeklyFlow over the same window — with income lines positive and costs
 * negative.
 * @returns {{ weeks, lines: [{key,label,icon,amount}], in, out, net, flow }}
 *          `out` is negative; `flow` is the weeklyFlow it came from.
 */
export function usualWeek(state, n = USUAL_WEEK_SPAN) {
  const flow = weeklyFlow(state, n);
  const lines = [
    ...flow.income.map((x) => ({ key: x.key, label: x.label, icon: x.icon, amount: x.amount })),
    ...flow.out.map((x) => ({ key: x.key, label: x.label, icon: x.icon, amount: -x.amount })),
  ];
  return { weeks: Math.max(1, flow.weeks), lines, in: flow.in, out: -flow.outTotal, net: flow.net, flow };
}

// ─────────────────────────────────────────────────────────────────────────────
// Money in and out in a usual week (Finances screen)
// ─────────────────────────────────────────────────────────────────────────────

/** Income streams, biggest usually first. `icon` is an Ionicons name. */
export const FLOW_IN = {
  tv: { label: "TV Money", icon: "tv" },
  matchday: { label: "Matchday", icon: "ticket" },
  sponsors: { label: "Sponsors", icon: "megaphone" },
  merit: { label: "League Merit", icon: "trophy" },
  merch: { label: "Merchandise", icon: "cart" },
  trade: { label: "Ground Trade", icon: "storefront" },
  events: { label: "Events", icon: "calendar" },
  other: { label: "Other", icon: "wallet" },
};
export const FLOW_OUT = {
  wages: { label: "Player Wages", icon: "people" },
  staff: { label: "Staff Wages", icon: "briefcase" },
  upkeep: { label: "Ground Upkeep", icon: "construct" },
  budgets: { label: "Budgets", icon: "pie-chart" },
  loans: { label: "Loan Repayments", icon: "card" },
  bonuses: { label: "Win Bonuses", icon: "ribbon" },
  matchday: { label: "Matchday Costs", icon: "shield" },
  events: { label: "Events", icon: "calendar" },
  other: { label: "Other", icon: "wallet" },
};

/** computeWeeklyIncome / computeWeeklyCosts line labels → stream keys. */
const INCOME_LINE = {
  "TV & Broadcasting": "tv",
  "League Merit": "merit",
  Merchandise: "merch",
  Sponsors: "sponsors",
  "Ticket Sales": "matchday",
  "Food & Drink": "matchday",
  Hospitality: "matchday",
};
const COST_LINE = { "Player Wages": "wages", "Staff Wages": "staff" };

/**
 * Entries that are not part of a usual week: building and upgrades, transfer
 * and loan fees, borrowed money, prizes, grants, one-off bonuses and the
 * random events' windfalls and bills.
 */
const ONE_OFF_TYPES = new Set([
  "construction", "facility", "transfer", "transfer_in", "transfer_out", "loan_income",
  "grant", "prize", "cup", "objective", "award", "event", "staff", "academy", "coins", "fine",
]);
const ONE_OFF_SPONSOR = /paid up front|signing bonus|deal early/i;
const isWeeklyLump = (f) => f.type === "income" && /^Weekly income/i.test(f.description || "");
const isWeeklyCosts = (f) => f.type === "wage" && /^Weekly costs/i.test(f.description || "");

/** True when a ledger entry is a usual, recurring bit of money. */
export function isRecurringEntry(f) {
  if (!f || typeof f.amount !== "number" || !f.amount) return false;
  if (ONE_OFF_TYPES.has(f.type)) return false;
  if (f.type === "loan" && f.amount > 0) return false; // the money borrowed
  if (f.type === "bonus" && f.amount > 0) return false; // season/cup bonuses
  if (f.type === "sponsor" && ONE_OFF_SPONSOR.test(f.description || "")) return false;
  return true;
}

/** Split a lump by line shares; lines map label → key. */
function splitLump(amount, lines, map, fallback) {
  const parts = (lines || []).filter((l) => map[l.label] && l.amount);
  const sum = parts.reduce((s, l) => s + l.amount, 0);
  if (!parts.length || !sum) return [[fallback, amount]];
  return parts.map((l) => [map[l.label], (amount * l.amount) / sum]);
}

function streamsOf(f, report) {
  const a = f.amount;
  if (isWeeklyLump(f)) return splitLump(a, f.breakdown || report?.income?.lines, INCOME_LINE, "tv");
  if (isWeeklyCosts(f)) return splitLump(a, f.breakdown || report?.costs?.lines, COST_LINE, "wages");
  if (a > 0) {
    if (f.type === "matchday") return [["matchday", a]];
    if (f.type === "sponsor") return [["sponsors", a]];
    if (f.type === "income") return [["trade", a]];
    if (f.type === "events") return [["events", a]];
    return [["other", a]];
  }
  switch (f.type) {
    case "wage": return [["wages", a]];
    case "upkeep": return [["upkeep", a]];
    case "budgets": return [["budgets", a]];
    case "loan": return [["loans", a]];
    case "bonus": return [["bonuses", a]];
    case "matchcost": return [["matchday", a]];
    case "events": return [["events", a]];
    default: return [["other", a]];
  }
}

const weekKey = (f) => `${f.season ?? 0}_${f.week ?? 0}`;

/**
 * A usual week's money, from the last `n` weeks of the ledger (across a season
 * change too): the average a week for each income stream and each cost,
 * leaving out building, upgrades, transfers and other one-offs.
 *
 * Old weekly-income entries carry no breakdown; they are split by the shares
 * of the last weekly report instead.
 *
 * @returns {{ weeks, income: [{key,label,icon,amount}], out: [{key,label,icon,amount}],
 *             in: number, outTotal: number, net: number }}
 *          amounts are positive; lists are sorted biggest first.
 */
export function weeklyFlow(state, n = 10) {
  const entries = (state?.finances || []).filter((f) => f && f.week != null && isRecurringEntry(f));
  // The n most recent weeks that saw any recurring money
  const keys = [...new Set(entries.map(weekKey))]
    .map((k) => k.split("_").map(Number))
    .sort((x, y) => y[0] - x[0] || y[1] - x[1])
    .slice(0, n)
    .map(([s, w]) => `${s}_${w}`);
  const inWindow = new Set(keys);
  const weeks = keys.length;
  const inn = {};
  const out = {};
  entries.forEach((f) => {
    if (!inWindow.has(weekKey(f))) return;
    streamsOf(f, state.weeklyReport).forEach(([k, v]) => {
      if (v > 0) inn[k] = (inn[k] || 0) + v;
      else out[k] = (out[k] || 0) - v;
    });
  });
  const list = (acc, meta) =>
    Object.entries(acc)
      .map(([key, total]) => ({ key, label: meta[key]?.label || meta.other.label, icon: meta[key]?.icon || meta.other.icon, amount: Math.round(total / Math.max(1, weeks)) }))
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  const income = list(inn, FLOW_IN);
  const outList = list(out, FLOW_OUT);
  const tIn = income.reduce((s, x) => s + x.amount, 0);
  const tOut = outList.reduce((s, x) => s + x.amount, 0);
  return { weeks, income, out: outList, in: tIn, outTotal: tOut, net: tIn - tOut };
}

// ── One week's books (Finances screen: the usual-week card opened) ──────────

/** The weeks the ledger still holds money for, newest first: [{ season, week }]. */
export function ledgerWeeks(state) {
  const keys = new Set((state?.finances || []).filter((f) => f && f.week != null && typeof f.amount === "number" && f.amount).map(weekKey));
  return [...keys]
    .map((k) => k.split("_").map(Number))
    .sort((a, b) => b[0] - a[0] || b[1] - a[1])
    .map(([season, week]) => ({ season, week }));
}

/** An entry line by line: [{ key, text, amount }] (the weekly lumps come apart into their streams). */
function partsOf(f, report) {
  const lump = isWeeklyLump(f) ? [f.breakdown || report?.income?.lines, INCOME_LINE] : isWeeklyCosts(f) ? [f.breakdown || report?.costs?.lines, COST_LINE] : null;
  if (lump) {
    const [lines, map] = lump, parts = (lines || []).filter((l) => map[l.label] && l.amount), sum = parts.reduce((s, l) => s + l.amount, 0);
    if (sum) return parts.map((l) => ({ key: map[l.label], text: l.label, amount: (f.amount * l.amount) / sum }));
  }
  return streamsOf(f, report).map(([key, amount]) => ({ key, text: f.description || "", amount }));
}

/**
 * Everything that came in and went out in one week, stream by stream, next to
 * the usual week (`flow`: weeklyFlow), with the one-offs on their own.
 * @returns {{ income, out: [{ key, label, icon, amount, usual, parts: [{ text, amount }] }],
 *             oneOffs: [ledger entry], in, outTotal, oneOff, net, usualNet }}
 *          stream amounts are positive; one-offs and nets are signed.
 */
export function weekBook(state, season, week, flow = weeklyFlow(state, USUAL_WEEK_SPAN)) {
  const entries = (state?.finances || []).filter((f) => f && typeof f.amount === "number" && f.amount && (f.season ?? 0) === season && Number(f.week) === week);
  const inn = {}, out = {}, oneOffs = [];
  entries.forEach((f) => {
    if (!isRecurringEntry(f)) return oneOffs.push(f);
    partsOf(f, state.weeklyReport).forEach((p) => {
      const side = p.amount > 0 ? inn : out;
      (side[p.key] = side[p.key] || []).push({ text: p.text, amount: Math.abs(p.amount) });
    });
  });
  const rows = (acc, meta, usual) =>
    [...new Set([...Object.keys(acc), ...usual.map((u) => u.key)])]
      .map((key) => ({
        key,
        label: meta[key]?.label || meta.other.label,
        icon: meta[key]?.icon || meta.other.icon,
        amount: Math.round((acc[key] || []).reduce((s, p) => s + p.amount, 0)),
        usual: usual.find((u) => u.key === key)?.amount || 0,
        parts: (acc[key] || []).sort((a, b) => b.amount - a.amount),
      }))
      .sort((a, b) => b.amount - a.amount || b.usual - a.usual);
  const income = rows(inn, FLOW_IN, flow.income), outs = rows(out, FLOW_OUT, flow.out);
  const tIn = income.reduce((s, x) => s + x.amount, 0), tOut = outs.reduce((s, x) => s + x.amount, 0), oneOff = oneOffs.reduce((s, f) => s + f.amount, 0);
  return { season, week, income, out: outs, oneOffs, in: tIn, outTotal: tOut, oneOff, net: tIn - tOut + oneOff, usualIn: flow.in, usualOut: flow.outTotal, usualNet: flow.net };
}

/** Treasurer's one-liner. */
export function treasurerSentence(state) {
  const u = usualWeek(state);
  const fm = staffMember(state, "financialManager");
  const who = fm ? fm.name.split(" ")[0] : "Nobody";
  const owed = debt(state);
  if (!fm) return `No financial manager: nobody is watching the books. In a usual week the club ${u.net >= 0 ? "clears" : "loses"} about ${formatMoney(Math.abs(u.net))}.`;
  const stars = staffStars(fm.rating);
  const slips = Math.max(0, 8 - stars * 2);
  return `${who}: "We ${u.net >= 0 ? "clear" : "lose"} about ${formatMoney(Math.abs(u.net))} a week${owed ? `, with ${formatMoney(owed)} still owed to the bank` : ", nothing owed"}." Saves ${stars * 4}% on borrowing; slip-ups about ${slips} times a season.`;
}
