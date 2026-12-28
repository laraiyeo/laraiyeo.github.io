/**
 * housePrices.js — what the neighbours ask for their houses.
 *
 * The houses round the ground follow the club: a bigger name, a higher
 * division and a better team all make the street worth more. The price a
 * plot had when the ground was first laid out is the least it can cost.
 */
import { plotPrice, plotRing } from "./groundBuilder";
import { leagueLevel } from "./clubScale";

const LEVEL_MULT = [1.35, 1.15, 1.05];
const START_RATING = 60;

/** The parts of the price that change over time: { rep, level, squad, factor }. */
export function neighbourhood(state) {
  const team = state?.teams?.find((t) => t.id === state.playerTeam);
  const level = Math.max(1, Math.round(leagueLevel(state) || 1));
  const best = (team?.players || []).filter((p) => !p.loanedOut).map((p) => p.overall || 0).sort((a, b) => b - a).slice(0, 14);
  const squad = best.length ? best.reduce((a, b) => a + b, 0) / best.length : START_RATING;
  const factor = (LEVEL_MULT[level - 1] || 1) * (1 + Math.max(0, squad - START_RATING) * 0.015);
  return { rep: team?.reputation ?? START_RATING, level, squad: Math.round(squad), factor };
}

/** Today's price of a plot with houses on it (0 once it's the club's). */
export function housePrice(state, plot, n = neighbourhood(state)) {
  if (!plot || plot.owned) return 0;
  return Math.max(plot.price || 0, Math.round((plotPrice(n.rep, plot.x, plot.y) * n.factor) / 1000) * 1000);
}

/** The ground with today's prices on the houses (the same object when nothing changed). */
export function pricedGround(state, ground = state?.ground) {
  if (!ground?.plots) return ground;
  const n = neighbourhood(state);
  let changed = false;
  const plots = ground.plots.map((p) => {
    if (p.owned) return p;
    const price = housePrice(state, p, n);
    if (price === p.price) return p;
    changed = true;
    return { ...p, price };
  });
  return changed ? { ...ground, plots } : ground;
}

/** Why the houses cost what they do, in a sentence. */
export function priceReason(state, plot) {
  const n = neighbourhood(state);
  const now = housePrice(state, plot, n);
  const up = plot?.price ? Math.round((now / plot.price - 1) * 100) : 0;
  const where = plotRing(plot.x, plot.y) >= 3 ? "on the edge of the ground" : "next to the ground";
  return `Terraced houses ${where}. The owners ask more as the club grows: its name, its division and the team all count.${up >= 3 ? ` The price is up ${up}% since the ground was laid out.` : ""}`;
}
