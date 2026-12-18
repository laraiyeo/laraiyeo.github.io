/**
 * ticketing.js — matchday pricing (tickets + food & drink).
 *
 * "Auto" follows a league-appropriate price. Manual prices trade attendance
 * for yield: demand falls as the price rises above the going rate, and is
 * capped by stadium capacity — so a small sold-out ground can charge more,
 * while an empty bowl should go cheaper. Food & drink spend per fan peaks
 * around the going rate. Pure math, no imports, so clubSystems can use it.
 */

export const defaultTicketing = () => ({ mode: "auto", price: null, concessionMode: "auto", concessionPrice: null });

/**
 * Going rate for a ticket, from the league's average weekly wage bill:
 * about 15 in League One, low-20s in the Championship, mid-30s at the top.
 * Prices rise with the square root of the league's money — wages are ten times
 * higher a division up, ticket prices aren't — so a mid-table top-flight club
 * takes a real-world-like £30–60M a season on the gate, not more than its wage bill.
 */
export function autoTicketPrice(wealth, reputation = 60) {
  const base = 10 + 26 * Math.sqrt(Math.max(0, wealth || 0) / 1_800_000);
  const rep = 0.85 + (reputation - 60) / 200;
  return Math.max(8, Math.min(120, Math.round(base * rep)));
}

export function autoConcessionPrice(wealth) {
  return Math.max(3, Math.min(18, Math.round((3 + wealth / 260000) * 2) / 2));
}

/**
 * @param o.capacity, o.reputation, o.revenueMult, o.wealth, o.ticketing,
 *          o.leaguePosition, o.totalTeams, o.form (-1..1)
 */
export function matchdayProjection(o) {
  const t = o.ticketing || defaultTicketing();
  const autoPrice = autoTicketPrice(o.wealth, o.reputation);
  const price = t.mode === "manual" && t.price > 0 ? t.price : autoPrice;
  const autoConc = autoConcessionPrice(o.wealth);
  const conc = t.concessionMode === "manual" && t.concessionPrice > 0 ? t.concessionPrice : autoConc;

  const rep = o.reputation ?? 60;
  const posBoost = o.totalTeams ? (1 - (o.leaguePosition - 1) / Math.max(1, o.totalTeams - 1)) * 0.12 : 0;
  const formBoost = (o.form || 0) * 0.06;
  // Fans who'd come at the going rate (can exceed 1 = more demand than seats)
  const baseDemand = 0.5 + rep / 180 + posBoost + formBoost;
  const elasticity = Math.pow(autoPrice / price, 1.15);
  const demand = Math.max(0.08, baseDemand * elasticity);
  const fill = Math.min(1, demand);
  const attendance = Math.round(o.capacity * fill);

  const spendRate = Math.max(0.1, 1.6 - (conc / autoConc) * 0.8);
  const perFanFood = conc * spendRate;
  const ticketRevenue = Math.round(attendance * price * (o.revenueMult || 1));
  const concessionRevenue = Math.round(attendance * perFanFood);

  const ratio = price / autoPrice;
  const mood = ratio <= 0.8 ? "Delighted" : ratio <= 1.05 ? "Happy" : ratio <= 1.3 ? "Grumbling" : "Furious";
  return {
    price,
    autoPrice,
    concessionPrice: conc,
    autoConcession: autoConc,
    demand,
    fill,
    attendance,
    capacity: o.capacity,
    soldOut: demand >= 1,
    ticketRevenue,
    concessionRevenue,
    total: ticketRevenue + concessionRevenue,
    fanMood: mood,
  };
}
