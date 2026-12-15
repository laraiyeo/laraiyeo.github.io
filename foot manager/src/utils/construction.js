/**
 * construction.js — builders, quotes and stage payments (Local Hero style).
 *
 * Every job on the ground goes to a builder. Three firms quote for the same
 * design: cheap & slow & unreliable, fair, or dear & quick. You pay a 20%
 * deposit to start, 40% when the frame is up and 40% on completion. When a
 * stage payment is due and the bank can't cover it, work stops, the finish
 * date slips and after a few weeks the crew goes off to another job.
 *
 * Pure functions; money moves through the `pay` callback the reducer passes in.
 */

import { BUILDINGS, buildCost, upgradeCost } from "./groundBuilder";

export const BUILDERS = [
  { id: "budget", name: "Northgate Builders", priceMult: 0.85, speedMult: 1.4, reliability: 0.62, eventMult: 1.7, blurb: "Cheap. Slow. Sometimes there." },
  { id: "fair", name: "Hartley Bros", priceMult: 1.0, speedMult: 1.0, reliability: 0.86, eventMult: 1, blurb: "A fair price and a fair pace." },
  { id: "premium", name: "Titan Construction", priceMult: 1.35, speedMult: 0.7, reliability: 0.98, eventMult: 0.35, blurb: "Dear, quick and on time." },
];
export const getBuilder = (id) => BUILDERS.find((b) => b.id === id) || BUILDERS[1];

export const PAYMENT_PLAN = [
  { at: 0, pct: 0.2, label: "Now" },
  { at: 0.5, pct: 0.4, label: "Frame up" },
  { at: 1, pct: 0.4, label: "Done" },
];
export const CREW_WARNING_WEEKS = 3;
export const CREW_PATIENCE_WEEKS = 6;

export const stageOf = (progress) => (progress < 0.3 ? "Groundworks" : progress < 0.7 ? "Frame" : "Fitting out");

const budgetOf = (s) => s.teams?.find((t) => t.id === s.playerTeam)?.budget || 0;

/** Expected weeks left at the builder's usual pace. */
export function weeksLeft(c) {
  const b = getBuilder(c.builder);
  const pace = b.reliability + (1 - b.reliability) * 0.5;
  return Math.max(0, Math.ceil(((1 - (c.progress || 0)) * (c.weeksTotal || 1)) / pace) + (c.delayWeeks || 0));
}

/**
 * Three quotes for one job. `inspectionWeek` (optional) lets each quote say
 * whether it finishes before the ground inspection.
 */
export function quotesFor(state, { cost, weeks }, inspectionWeek = null) {
  return BUILDERS.map((b) => {
    const price = Math.round(cost * b.priceMult);
    const w = Math.max(1, Math.round(weeks * b.speedMult));
    const finishWeek = (state.currentWeek || 1) + w;
    return {
      builder: b.id,
      name: b.name,
      blurb: b.blurb,
      reliability: b.reliability,
      price,
      weeks: w,
      finishWeek,
      payments: PAYMENT_PLAN.map((p) => ({ label: p.label, amount: Math.round(price * p.pct) })),
      deposit: Math.round(price * PAYMENT_PLAN[0].pct),
      beforeInspection: inspectionWeek ? finishWeek <= inspectionWeek : null,
    };
  });
}

/**
 * Open a contract: takes the deposit and returns { state, contract } or
 * { state, error } when the deposit can't be covered.
 */
export function startContract(state, job, builderId, pay) {
  const b = getBuilder(builderId);
  const price = Math.round(job.cost * b.priceMult);
  const deposit = Math.round(price * PAYMENT_PLAN[0].pct);
  if (budgetOf(state) < deposit) return { state, error: `Not enough for the ${deposit} deposit` };
  const contract = {
    id: `job_${job.kind}_${Date.now() % 1e7}_${Math.floor(Math.random() * 9999)}`,
    kind: job.kind,
    label: job.label,
    target: job.target,
    builder: b.id,
    builderName: b.name,
    price,
    weeksTotal: Math.max(1, Math.round(job.weeks * b.speedMult)),
    progress: 0,
    paid: [true, false, false],
    stalledWeeks: 0,
    delayWeeks: 0,
    started: { season: state.currentSeason, week: state.currentWeek },
    status: "active",
    closed: job.closed || 0,
  };
  let s = pay(state, -deposit, "construction", `${job.label}: deposit to ${b.name} (${PAYMENT_PLAN[0].pct * 100}%)`, { contractId: contract.id });
  s = { ...s, contracts: [...(s.contracts || []), contract] };
  return { state: s, contract };
}

/**
 * One week on every active contract. Returns { state, events } where events
 * are { type: 'payment'|'stalled'|'resumed'|'warning'|'abandoned'|'done', contract }.
 */
export function tickContracts(state, pay, rng = Math.random) {
  let s = state;
  const events = [];
  const contracts = (s.contracts || []).map((c) => {
    if (c.status !== "active" && c.status !== "stalled") return c;
    const b = getBuilder(c.builder);
    let next = { ...c, paid: [...c.paid] };
    const wasStalled = c.status === "stalled";
    // Try to settle any payment that's due (taken as soon as the bank can cover it)
    const settle = () => {
      for (let i = 1; i < PAYMENT_PLAN.length; i++) {
        if (next.paid[i] || next.progress + 1e-9 < PAYMENT_PLAN[i].at) continue;
        const amount = Math.round(next.price * PAYMENT_PLAN[i].pct);
        if (budgetOf(s) >= amount) {
          s = pay(s, -amount, "construction", `${next.label}: ${PAYMENT_PLAN[i].label.toLowerCase()} payment to ${next.builderName}`, { contractId: next.id });
          next.paid[i] = true;
          events.push({ type: "payment", contract: next, amount, stage: PAYMENT_PLAN[i].label });
        } else {
          next.progress = Math.min(next.progress, PAYMENT_PLAN[i].at);
          return amount;
        }
      }
      return 0;
    };
    let owed = settle();
    if (!owed) {
      if (next.delayWeeks > 0) next.delayWeeks -= 1;
      else next.progress = Math.min(1, next.progress + (1 / next.weeksTotal) * (rng() < b.reliability ? 1 : 0.5));
      owed = settle();
    }
    if (owed) {
      next.status = "stalled";
      next.stalledWeeks = (next.stalledWeeks || 0) + 1;
      next.owed = owed;
      if (next.stalledWeeks === 1) events.push({ type: "stalled", contract: next, amount: owed });
      if (next.stalledWeeks === CREW_WARNING_WEEKS) events.push({ type: "warning", contract: next, amount: owed });
      if (next.stalledWeeks >= CREW_PATIENCE_WEEKS) {
        next.status = "abandoned";
        events.push({ type: "abandoned", contract: next });
      }
      return next;
    }
    next.owed = 0;
    if (wasStalled) {
      next.status = "active";
      next.stalledWeeks = 0;
      events.push({ type: "resumed", contract: next });
    }
    if (next.progress >= 1 && next.paid.every(Boolean)) {
      next.status = "done";
      next.finished = { season: s.currentSeason, week: s.currentWeek };
      events.push({ type: "done", contract: next });
    }
    return next;
  });
  // Keep finished jobs for a while so the Works list can show them
  const keep = contracts.filter((c) => c.status === "active" || c.status === "stalled" || ((c.finished || c.started)?.season === s.currentSeason && contracts.indexOf(c) >= contracts.length - 12));
  return { state: { ...s, contracts: keep }, events };
}

export const activeContracts = (state) => (state.contracts || []).filter((c) => c.status === "active" || c.status === "stalled");

/** Money still to pay on live contracts (for the treasurer's warnings). */
export function outstandingPayments(state) {
  return activeContracts(state).reduce((sum, c) => sum + PAYMENT_PLAN.reduce((a, p, i) => a + (c.paid[i] ? 0 : Math.round(c.price * p.pct)), 0), 0);
}

/** Is there already a job on this stand / plot / corner? */
export function jobOn(state, target) {
  return activeContracts(state).find((c) =>
    (target.standKey && c.target?.standKey === target.standKey) ||
    (target.plotId && c.target?.plotId === target.plotId) ||
    (target.corner && c.target?.corner === target.corner),
  );
}

/**
 * Facilities screen: where a legacy facility (training ground, academy…)
 * stands on the ground. { type, level, maxLevel, maxed, cost, upgrading,
 * noPlot } where `upgrading` is { toLevel, weeksLeft, stalled } while
 * builders are on it (instant-pay legacy work or a contractor's job), and
 * `noPlot` says a first build has nowhere to go. Null for unknown keys and
 * the stadium (which has its own builder).
 */
export function facilityStatus(state, key) {
  const type = Object.keys(BUILDINGS).find((t) => BUILDINGS[t].facility === key);
  if (!type) return null;
  const def = BUILDINGS[type];
  const plots = state?.ground?.plots || [];
  const plot = plots.find((p) => p.building?.type === type && p.building.work) || plots.find((p) => p.building?.type === type);
  const b = plot?.building || null;
  const level = b ? b.level || 0 : state?.ground ? 0 : state?.facilities?.[key]?.level ?? 0;
  let upgrading = null;
  if (b?.work) {
    const c = b.work.contractId ? (state.contracts || []).find((x) => x.id === b.work.contractId) : null;
    upgrading = {
      toLevel: b.work.toLevel || level + 1,
      weeksLeft: c ? weeksLeft(c) : Math.max(1, b.work.weeksLeft || 1),
      stalled: c?.status === "stalled",
      builder: c?.builderName || null,
    };
  }
  const maxed = level >= def.maxLevel;
  const cost = maxed ? Infinity : b ? upgradeCost(type, level) : buildCost(type);
  const noPlot = !b && !plots.some((p) => p.owned && !p.building);
  return { key, type, level, maxLevel: def.maxLevel, maxed, cost, upgrading, noPlot, plotId: plot?.id || null };
}
