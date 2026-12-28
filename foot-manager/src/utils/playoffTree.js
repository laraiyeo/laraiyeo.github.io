/**
 * playoffTree.js — play-offs of any shape (leagueRules.js `po` / `title`):
 * who meets whom in each stage, and playing the ones the manager isn't in.
 *
 * Seeds are club ids, best first. A played tie:
 *   { h, a, hg, ag, pens, w, legs: null | [[hg, ag], …], played }
 * `h` is the higher seed. In a two-leg tie hg / ag are the aggregate and each
 * leg reads [higher seed's goals, lower seed's goals]; the higher seed is at
 * home in the second leg.
 */
import { seeded, simulateScore, simulateExtra, simulatePens } from "./sim";
import { hashStr } from "./fictional";

const S = (v) => (v == null ? null : String(v));

/** How many clubs a spec's play-offs need. */
export const fieldSize = (spec) => (spec ? spec.to - spec.from + 1 : 0);

/**
 * The clubs of stage `si`: whoever came through the last one plus the seeds
 * that enter now (the best seeds enter last). → pairs [[higher, lower], …]
 */
export function stagePairs(spec, seeds, si, through = []) {
  const rank = new Map(seeds.map((id, i) => [S(id), i]));
  // Seeds not in yet: the lowest-placed ones enter first
  let taken = 0;
  for (let i = 0; i < si; i++) taken += spec.stages[i].enter || 0;
  const enter = spec.stages[si].enter || 0;
  const coming = enter ? seeds.slice(seeds.length - taken - enter, seeds.length - taken) : [];
  const field = [...through, ...coming].map(S).sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99));
  const out = [];
  for (let i = 0; i < Math.floor(field.length / 2); i++) out.push([field[i], field[field.length - 1 - i]]);
  return out;
}

/**
 * Extra time in this stage? Usual where penalties would follow; a stage can
 * say otherwise (leagueRules.js `extra`).
 */
export const stageExtra = (stage) => stage?.extra ?? stage?.level !== "seed";

/** Decide a tie from its legs. → { hg, ag, w, pens } (w null: needs penalties) */
export function settle(h, a, legs, { level } = {}) {
  const hg = legs.reduce((n, l) => n + l[0], 0);
  const ag = legs.reduce((n, l) => n + l[1], 0);
  return { hg, ag, pens: null, w: hg > ag ? h : ag > hg ? a : level === "seed" ? h : null };
}

/** Play one tie from the clubs' strengths. */
export function simulateTreeTie(h, a, stage, ratingOf, r) {
  const rh = ratingOf(h);
  const ra = ratingOf(a);
  const legs = [];
  if (stage.legs === 2) {
    const [g1, g2] = simulateScore(ra, rh, r);
    legs.push([g2, g1]);
    legs.push(simulateScore(rh, ra, r));
  } else legs.push(simulateScore(rh, ra, r, !!stage.neutral));
  let aet = false;
  const goals = (i) => legs.reduce((n, l) => n + l[i], 0);
  if (stageExtra(stage) && goals(0) === goals(1)) {
    const x = simulateExtra(rh, ra, r, !!stage.neutral);
    const last = legs.length - 1;
    legs[last] = [legs[last][0] + x[0], legs[last][1] + x[1]];
    aet = true;
  }
  const res = settle(h, a, legs, stage);
  if (res.w == null) {
    res.pens = simulatePens(rh, ra, r);
    res.w = res.pens[0] > res.pens[1] ? h : a;
  }
  return { h, a, ...res, legs: stage.legs === 2 ? legs : null, ...(aet ? { aet } : {}), played: true };
}

/** Every stage played out: { seeds, stages: [{ name, legs, neutral, ties }], winners } */
export function simulateTree(spec, seeds, ratingOf, seedStr) {
  const r = seeded(hashStr(seedStr));
  const ids = seeds.map(S);
  const stages = [];
  let through = [];
  spec.stages.forEach((stage, si) => {
    const ties = stagePairs(spec, ids, si, through).map(([h, a]) => simulateTreeTie(h, a, stage, ratingOf, r));
    through = ties.map((t) => t.w);
    stages.push({ name: stage.name, legs: stage.legs, neutral: !!stage.neutral, ties });
  });
  return { seeds: ids, stages, winners: through };
}

/** The first stage as it stands, nothing played (the season still running). */
export const projectedTree = (spec, seeds) => ({
  seeds: seeds.map(S),
  stages: spec.stages.map((stage, si) => ({
    name: stage.name,
    legs: stage.legs,
    neutral: !!stage.neutral,
    ties: si === 0 ? stagePairs(spec, seeds, 0).map(([h, a]) => ({ h, a, played: false })) : [],
  })),
  winners: [],
});

/** How many ties stage `si` has (for brackets drawn before it is known). */
export function stageTies(spec, si) {
  let n = 0;
  for (let i = 0; i <= si; i++) n = (i ? Math.floor(n / 2) : 0) + (spec.stages[i].enter || 0);
  return Math.floor(n / 2);
}
