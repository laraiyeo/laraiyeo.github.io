/**
 * groundPlan.js — from the ground you have to the ground you drew.
 *
 * Compares the real ground with a sandbox design and lists what it takes to
 * get there, in an order that works: houses to buy, buildings to put up,
 * move or upgrade, stands, corners, lights, pitch and seats, each with what
 * it costs today. The Ground screen shows the total next to a design, and a
 * club can pick one design to build towards (state.buildTarget).
 */
import { FLOODLIGHT_OPTIONS, PITCH_OPTIONS, SEAT_TIERS, getStadiumCapacity } from "./clubSystems";
import {
  BUILDINGS, CORNER_KEYS, CORNER_LABELS, CORNER_STANDS, STAND_DEFS, STAND_KEYS, buildCost, buildWeeksFor, buildingName, cornerBlock, cornerCost, normalizeStand, quoteStand, recomputeStadium, upgradeCost,
} from "./groundBuilder";
import { housePrice, neighbourhood } from "./housePrices";
import { jobOn } from "./construction";

export const PLAN_GROUPS = [
  { id: "land", name: "Houses to buy", icon: "home" },
  { id: "buildings", name: "Buildings", icon: "business" },
  { id: "stands", name: "Stands", icon: "people" },
  { id: "corners", name: "Corners", icon: "apps" },
  { id: "options", name: "Lights, pitch and seats", icon: "flash" },
];
const CLEAR_CORNER = 200_000;
/** The level a building has, or will have once the builders on it are done. */
const levelOf = (b) => (b ? Math.max(b.level || 0, b.work?.toLevel || 0) : 0);
const place = (p) => `plot ${p.x + 1}-${p.y + 1}`;

/**
 * Everything between `state`'s ground and `design` { stadium, ground }.
 * @returns { steps, cost, salvage, groups, count, extras, waiting, done }
 *   steps: [{ id, group, kind, label, detail, cost, now, weeks, blocked, busy, … }]
 *   `cost` is all that's left on the step, `now` what the next go at it costs.
 */
export function groundPlan(state, design) {
  const steps = [];
  const extras = [];
  if (!state?.ground || !state?.stadium || !design?.stadium || !design?.ground) return summary(steps, extras);
  const near = neighbourhood(state);
  const mine = new Map(state.ground.plots.map((p) => [p.id, p]));

  // ── The plots ──
  const wants = [];
  const spare = [];
  design.ground.plots.forEach((d) => {
    const p = mine.get(d.id);
    if (!p) return;
    if (d.owned && !p.owned) steps.push({ id: `land_${p.id}`, group: "land", kind: "land", plotId: p.id, label: `Buy the houses on ${place(p)}`, detail: d.building ? `for the ${buildingName(d.building.type, levelOf(d.building)).toLowerCase()}` : "kept as open land", cost: housePrice(state, p, near), weeks: 0 });
    const t = d.building && BUILDINGS[d.building.type] ? d.building : null;
    const c = p.building;
    if (c && (!t || t.type !== c.type)) spare.push({ p, c, forced: !!t });
    if (t) wants.push({ p, t, c: c?.type === t.type ? c : null });
  });
  // A building of ours in the way: it stands on a wanted plot, or it uses up the number allowed of its kind
  const have = {};
  state.ground.plots.forEach((p) => p.building && (have[p.building.type] = (have[p.building.type] || 0) + 1));
  const need = {};
  wants.forEach((w) => !w.c && (need[w.t.type] = (need[w.t.type] || 0) + 1));
  spare.filter((x) => x.forced).forEach((x) => have[x.c.type]--);
  spare.filter((x) => !x.forced).forEach((x) => {
    const over = (have[x.c.type] || 0) + (need[x.c.type] || 0) > (BUILDINGS[x.c.type]?.maxCount || 1);
    if (over) { x.forced = true; have[x.c.type]--; }
  });
  spare.forEach((x) => {
    const lv = Math.max(1, x.c.level || 0);
    const s = { id: `clear_${x.p.id}`, group: "buildings", kind: "clear", plotId: x.p.id, label: `Knock down the ${buildingName(x.c.type, lv).toLowerCase()}`, detail: x.forced ? `on ${place(x.p)}: the plan needs it moved` : `on ${place(x.p)}: not in the plan`, cost: 0, salvage: Math.round(buildCost(x.c.type) * 0.25 * lv), weeks: 0, busy: !!x.c.work };
    if (x.forced) steps.push(s);
    else extras.push(s);
  });
  wants.forEach(({ p, t, c }) => {
    const def = BUILDINGS[t.type];
    const to = Math.min(def.maxLevel, Math.max(1, levelOf(t)));
    const from = levelOf(c);
    if (c && from >= to) {
      if (c.work) steps.push({ id: `build_${p.id}`, group: "buildings", kind: "upgrade", plotId: p.id, type: t.type, label: buildingName(t.type, to), detail: "The builders are on it", cost: 0, weeks: 0, busy: true });
      return;
    }
    let cost = c ? 0 : buildCost(t.type);
    for (let l = Math.max(1, from); l < to; l++) cost += upgradeCost(t.type, l);
    let blocked = null;
    if (!p.owned) blocked = "Buy the houses first";
    else if (!c && p.building) blocked = `Knock down the ${buildingName(p.building.type, p.building.level).toLowerCase()} first`;
    else if (!c && state.ground.plots.filter((q) => q.building?.type === t.type).length >= (def.maxCount || 1)) blocked = `Knock down the old ${def.name.toLowerCase()} first`;
    steps.push({
      id: `build_${p.id}`, group: "buildings", kind: c ? "upgrade" : "build", plotId: p.id, type: t.type, label: to > 1 ? `${buildingName(t.type, to)} (level ${to})` : def.name,
      detail: c?.work ? `On ${place(p)}: the builders are taking it to level ${from}` : c ? `On ${place(p)}: level ${from} now` : `On ${place(p)}`,
      cost, now: c ? upgradeCost(t.type, from) : buildCost(t.type), weeks: buildWeeksFor(t.type, c ? from + 1 : 1) + 1, blocked, busy: !!c?.work,
    });
  });

  // ── Stands: measured from what a running job will leave behind ──
  const target = recomputeStadium({ ...design.stadium, stands: Object.fromEntries(STAND_KEYS.map((k) => [k, { ...normalizeStand(design.stadium.stands?.[k]), works: null }])) });
  STAND_KEYS.forEach((k) => {
    const job = jobOn(state, { standKey: k });
    const base = job?.target?.draft ? { ...state.stadium, stands: { ...state.stadium.stands, [k]: { ...job.target.draft, works: null } } } : state.stadium;
    // (the corners are steps of their own: a stand is quoted without them holding it back)
    const q = quoteStand({ ...base, corners: {} }, k, target.stands[k]);
    if (!q.changes.length) {
      if (job) steps.push({ id: `stand_${k}`, group: "stands", kind: "stand", standKey: k, label: STAND_DEFS[k].name, detail: "The builders are on it", cost: 0, weeks: 0, busy: true });
      return;
    }
    const joined = (target.stands[k].length || 1) < 1 ? CORNER_KEYS.filter((ck) => state.stadium.corners?.[ck] && CORNER_STANDS[ck].includes(k)) : [];
    steps.push({ id: `stand_${k}`, group: "stands", kind: q.cosmeticOnly ? "paint" : "stand", standKey: k, draft: q.draft, label: STAND_DEFS[k].name, detail: q.changes.join(", "), places: q.placesAfter - q.placesBefore, cost: q.cost, now: q.cost, weeks: q.weeks, closed: q.closed, busy: !!job, blocked: q.errors[0] || (joined.length ? `Clear the ${CORNER_LABELS[joined[0]]} corner first` : null) });
  });
  CORNER_KEYS.forEach((ck) => {
    const on = !!target.corners?.[ck], was = !!state.stadium.corners?.[ck], job = jobOn(state, { corner: ck });
    if (on === was) return;
    const name = `${CORNER_LABELS[ck][0].toUpperCase()}${CORNER_LABELS[ck].slice(1)} corner`;
    if (job) return steps.push({ id: `corner_${ck}`, group: "corners", kind: "corner", corner: ck, label: name, detail: "The builders are on it", cost: 0, weeks: 0, busy: true });
    const cost = on ? cornerCost(target, ck) : CLEAR_CORNER;
    steps.push({ id: `corner_${ck}`, group: "corners", kind: "corner", corner: ck, label: on ? `Fill in the ${name.toLowerCase()}` : `Clear the ${name.toLowerCase()}`, detail: on ? "Joins the two stands" : "Back to open ground", cost, now: on ? cornerCost(state.stadium, ck) : cost, weeks: on ? 8 : 2, blocked: on ? cornerBlock(state.stadium, ck) : null });
  });

  // ── Lights, pitch, seats ──
  const option = (key, list, label, costOf) => {
    const o = list.find((x) => x.id === design.stadium[key]);
    if (!o || (state.stadium[key] || list[0].id) === o.id) return;
    steps.push({ id: `opt_${key}`, group: "options", kind: "option", option: key, value: o.id, label: `${label}: ${o.name}`, detail: key === "seatTier" ? "Charged by the seat: cheapest once the stands are the size you want" : "Done at once", cost: costOf(o, target), now: costOf(o, state.stadium), weeks: 0 });
  };
  option("floodlights", FLOODLIGHT_OPTIONS, "Floodlights", (o) => o.cost);
  option("pitch", PITCH_OPTIONS, "Pitch", (o) => o.cost);
  option("seatTier", SEAT_TIERS, "Seats", (o, st) => getStadiumCapacity(st) * o.costPerSeat);
  return summary(steps, extras);
}

function summary(steps, extras) {
  const order = { clear: 0, land: 1 };
  steps.sort((a, b) => (order[a.kind] ?? 2) - (order[b.kind] ?? 2));
  const sum = (list) => list.reduce((a, s) => a + (s.cost || 0), 0);
  const groups = PLAN_GROUPS.map((g) => ({ ...g, steps: steps.filter((s) => s.group === g.id) })).filter((g) => g.steps.length).map((g) => ({ ...g, cost: sum(g.steps) }));
  const busy = steps.filter((s) => s.busy).length;
  return { steps, extras, groups, cost: sum(steps), salvage: steps.reduce((a, s) => a + (s.salvage || 0), 0), count: steps.length, busy, done: !steps.length };
}

/** Is there anything to do on this step right now? */
export const stepReady = (s) => !s.busy && !s.blocked;

/** The design the club is building towards, or null: { design, plan, progress }. */
export function buildTarget(state) {
  const t = state?.buildTarget;
  const design = t && (state.sandboxDesigns || []).find((d) => d.id === t.id);
  if (!design) return null;
  const plan = groundPlan(state, design);
  // How far along: by what's left to pay against the bill on the day it was picked
  const progress = plan.done ? 1 : t.cost > 0 ? Math.max(0, Math.min(0.99, 1 - plan.cost / t.cost)) : 0;
  return { design, plan, progress, since: t };
}

/** Pick a design to build towards (null: stop). */
export function setBuildTarget(state, id) {
  if (!id) return { ...state, buildTarget: null };
  const design = (state.sandboxDesigns || []).find((d) => d.id === id);
  if (!design) return state;
  return { ...state, buildTarget: { id, cost: groundPlan(state, design).cost, season: state.currentSeason || 1, week: state.currentWeek || 1 } };
}
