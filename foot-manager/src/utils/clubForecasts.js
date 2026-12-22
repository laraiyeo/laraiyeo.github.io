/**
 * clubForecasts.js — Local Hero's "every setting tells you what it will do".
 *
 * One sentence per budget preset and per staff role, computed from the same
 * functions the weekly simulation uses, so the text never lies.
 */
import { BUDGETS, budgetIndex, presetAmount, WIN_BONUS_BOOST, COMMUNITY_MOOD, YOUTH_SPEED, winBonusCutFor, winBonusSettled, winBonusInForce, winBonusMoraleHit } from "./budgets";
import { groundsmanSentence, pitchModel } from "./pitch";
import { mediaForecast } from "./media";
import { EVENTS, paSentence, EVENTS_BUDGET_HELPERS, helpersMax } from "./events";
import { STAFF_ROLES, staffStars, getScoutAccuracy, computeWeeklyCosts, formatMoney } from "./clubSystems";
import { effStars } from "./staffSystem";
import { sponsorSlots, dealEveryWeeks, sponsorSummary } from "./sponsors";
import { treasurerSentence, usualWeek } from "./finance";
import { getSeasonLength } from "./grading";
import { groundEffects } from "./groundBuilder";
import { moneyScale } from "./clubScale";
import { staffMember, staffRating } from "./staffRelativity";

const fmt = (n) => {
  const a = Math.abs(n);
  return a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
};

function winRate(state) {
  const me = (state.league || []).find((e) => e.teamId === state.playerTeam);
  if (me?.played >= 4) return me.won / me.played;
  return 0.38;
}


export function budgetForecast(state, key, idx = budgetIndex(state, key)) {
  const amt = presetAmount(state, key, idx);
  const games = getSeasonLength(state);
  switch (key) {
    case "winBonus": {
      // Judged against the level the squad played their last game on (budgets.js):
      // a change only lands at the next game, so flicking presets here does nothing
      const cur = winBonusInForce(state);
      const set = budgetIndex(state, "winBonus");
      const cut = state?.winBonusCut?.left > 0 ? state.winBonusCut : null;
      const names = BUDGETS.winBonus.presets;
      let sore = "";
      if (cut && idx >= cut.from) sore = ` Back to ${names[cut.from].label.toLowerCase()}: the sulk ends from the next game (the morale knock stays).`;
      else if (cut) sore = ` The squad are still sore about the cut: no bonus edge and a little below par for ${cut.left} more game${cut.left === 1 ? "" : "s"}.`;
      const would = idx < cur && (cut ? idx < cut.to : winBonusSettled(state)) ? winBonusCutFor(cut ? cut.from : cur, idx) : null;
      const warn = would ? ` They're used to ${names[cut ? cut.from : cur].label.toLowerCase()}: playing the next game on this loses the bonus edge altogether, knocks squad morale (−${winBonusMoraleHit(would)}) and costs a little effort for about ${would.games} games.` : "";
      const when = idx !== cur && idx === set ? " Takes effect from the next game." : "";
      if (!idx) return `No bonus: the players get their wages and that's it.${warn}${sore}${when}`;
      const wins = Math.round(games * winRate(state));
      const gd = Math.round(WIN_BONUS_BOOST[idx] * 0.23 * games);
      return `Paid only after a win: about ${fmt(amt * wins)} a season (${wins} wins). Worth about ${gd} goals better on goal difference.${warn}${sore}${when}`;
    }
    case "pitch":
      return groundsmanSentence(state, idx);
    case "media":
      return mediaForecast(state, idx);
    case "commercial": {
      const slots = sponsorSlots(state);
      const free = slots.filter((sl) => !(state.sponsors || []).some((d) => d.slot === sl.id)).length;
      const every = dealEveryWeeks(state, idx);
      const auto = state.staff?.commercialManager ? "The commercial manager sells the boards and the matchday himself." : "Without a commercial manager every deal is yours to sign.";
      return `${slots.length - free} of ${slots.length} spaces sold, bringing in about ${fmt(sponsorSummary(state).weeklyEquivalent)} a week. A new offer every ${every} weeks or so. ${auto}`;
    }
    case "community": {
      const w = staffStars(staffRating(state, "welfareOfficer"));
      const per = COMMUNITY_MOOD[idx] + w * 0.04;
      if (per <= 0) return "Not much without a budget: the town hears about the club only on matchdays.";
      return `Families about +${(per * 20).toFixed(0)} happier over twenty weeks, core fans a little too — and grant panels notice community work.`;
    }
    case "events": {
      // Events are free to put on: the budget buys helpers (events.js)
      const now = helpersMax(state);
      const here = now - EVENTS_BUDGET_HELPERS[budgetIndex(state, "events")] + EVENTS_BUDGET_HELPERS[idx];
      if (!idx) return `No expenses: the clubhouse and staff bring ${here} helpers for the calendar.`;
      return `${EVENTS_BUDGET_HELPERS[idx]} more helper${EVENTS_BUDGET_HELPERS[idx] === 1 ? "" : "s"} for the calendar (${here} in all), so more events can be on at once.`;
    }
    case "youth": {
      const yc = staffStars(staffRating(state, "youthCoach"));
      if (!idx && !yc) return "Volunteers keep the kids ticking over, and the trials are guesswork.";
      return `Academy players develop about ${Math.round((YOUTH_SPEED[idx] + yc * 0.04) * 100)}% faster than with volunteers alone.`;
    }
    default:
      return BUDGETS[key]?.desc || "";
  }
}

/** What the strongest sides have vs us: "the side's the 6th strongest of 20". */
function strengthRank(state) {
  const str = (t) => {
    const top = [...(t.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
    return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  };
  const ranked = [...(state.teams || [])].sort((a, b) => str(b) - str(a));
  return { rank: ranked.findIndex((t) => t.id === state.playerTeam) + 1, n: ranked.length };
}

const ord = (p) => `${p}${p % 10 === 1 && p % 100 !== 11 ? "st" : p % 10 === 2 && p % 100 !== 12 ? "nd" : p % 10 === 3 && p % 100 !== 13 ? "rd" : "th"}`;

/**
 * The treasurer's line. Before any money has moved (the first week) there's no
 * usual week to describe, so say so — with the one figure already known, the
 * wage bill — instead of "the club clears about $0".
 */
export function treasurerLine(state) {
  const uw = usualWeek(state);
  if ((uw.flow?.weeks ?? 0) > 0 && (uw.lines || []).length) return treasurerSentence(state);
  const team = (state.teams || []).find((t) => t.id === state.playerTeam);
  const wages = Math.abs(computeWeeklyCosts({ team, staff: state.staff }).total || 0);
  const bill = wages ? `the wage bill alone is ${formatMoney(wages)} a week` : "nothing has come in or gone out";
  const fm = staffMember(state, "financialManager");
  return fm
    ? `${fm.name.split(" ")[0]}: "Not enough data yet to say what a usual week looks like — ${bill}. Give it a week or two."`
    : `No financial manager: nobody is watching the books. Not enough data yet for a usual week; ${bill}.`;
}

/** One concrete sentence about what this member of staff is doing for the club. */
export function staffSentence(state, role) {
  const m = staffMember(state, role);
  const st = effStars(m);
  const first = m?.name?.split(" ")[0];
  switch (role) {
    case "headCoach": {
      const { rank, n } = strengthRank(state);
      if (!m) return `No head coach: the side's the ${ord(rank)} strongest of ${n} on paper, and nobody's getting more out of them.`;
      return `${st >= 4 ? "Gets more out of them than most" : st >= 2 ? "Gets about what most would" : "Gets less out of them than most"}: +${(m.rating * 0.03).toFixed(1)} match strength. The side's the ${ord(rank)} strongest of ${n}.`;
    }
    case "scout": {
      // Half the OVR band the market shows for an unscouted player (utils/scouting.js)
      const spread = Math.ceil(require("./scouting").baseRatingWidth(state) / 2);
      if (!m) return `No scout: players are heard of by word of mouth and read rough (ratings ±${spread}).`;
      return `Reads players to within about ±${spread} of the truth and finds the market's bargains.`;
    }
    case "groundsman":
      return m ? groundsmanSentence(state) : `${groundsmanSentence(state)} Without a groundsman the pitch won't get far.`;
    case "commercialManager":
      return budgetForecast(state, "commercial");
    case "mediaOfficer":
      return m ? mediaForecast(state) : `Nobody posting: the club's ${(state.fans?.followers || 0).toLocaleString()} followers stay where they are — or drift.`;
    case "pa":
      return paSentence(state);
    case "secretary":
      if (!m) return "Nobody on the forms: mix-ups now and then, and stewards at the full rate.";
      return `Mix-ups with the forms ${st >= 4 ? "hardly ever" : st >= 2 ? "now and then" : "fairly often"}. Stewards organised at ${100 - st * 3}% of the usual cost.`;
    case "financialManager":
      return treasurerLine(state);
    case "welfareOfficer":
      if (!m) return "Nobody running community work: the volunteers look after themselves.";
      return `${budgetForecast(state, "community")} Brings ${st} extra helpers for events.`;
    case "youthCoach":
      return m ? `${budgetForecast(state, "youth")} Intakes arrive with +${st} potential.` : budgetForecast(state, "youth");
    case "stadiumManager":
      return m ? `Queues and stewarding: food stalls serve ${(groundEffects(state.ground).servingCapacity + st * 1500).toLocaleString()}, matchday takings +${st * 2}%, and ${st} more helpers on event days.` : "Nobody running matchdays: longer queues and ordinary takings.";
    case "physio":
      return m ? `Injured players heal about ${st * 8}% faster.` : "No physio: injuries run their full course.";
    case "fitnessCoach":
      return m ? `Fatigue down ${(m.rating * 0.4).toFixed(0)}%: fresher legs late on and in congested weeks.` : "No fitness coach: legs go in the last twenty minutes.";
    case "assistantManager":
      return m ? `Match-day help from the bench: +${(m.rating * 0.015).toFixed(1)} strength.` : "No assistant: you're on your own on the touchline.";
    case "analyst":
      return m ? `Opposition reports before every game: +${(m.rating * 0.012).toFixed(1)} match prep.` : "No analyst: you go into games blind.";
    case "attackCoach":
    case "defenceCoach":
    case "goalkeepingCoach":
      return m ? `${STAFF_ROLES[role].effect(m.rating)} for the players in their unit.` : `Nobody in the chair: ${STAFF_ROLES[role].description.toLowerCase()} doesn't happen.`;
    default:
      return m ? STAFF_ROLES[role]?.effect(m.rating) || "" : "Vacant.";
  }
}

/** "Four empty chairs. Until they're filled, those jobs are yours." */
export function emptyChairs(state) {
  const n = Object.keys(STAFF_ROLES).filter((r) => !state.staff?.[r]).length;
  if (!n) return "Every chair is filled.";
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  return `${words[n] || n} empty chair${n > 1 ? "s" : ""}. Until they're filled, those jobs are yours.`;
}

export { moneyScale, pitchModel };
