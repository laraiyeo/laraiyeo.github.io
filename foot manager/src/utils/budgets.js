/**
 * budgets.js — "What they get to spend" (Local Hero's budget sliders).
 *
 * Each budget has four presets, priced for a top-flight club and scaled to
 * the league with moneyScale(). Every preset comes with a forecast sentence
 * computed from the same model the season uses (see clubForecasts.js).
 */
import { moneyScale, niceMoney } from "./clubScale";

export const BUDGETS = {
  winBonus: {
    name: "Win bonus", who: "The squad", icon: "trophy", color: "#FFC94A", perWin: true,
    desc: "Paid to the players after every win. Diminishing returns: the first bit buys the most.",
    presets: [
      { id: "none", label: "None", amount: 0 },
      { id: "drink", label: "A drink", amount: 150_000 },
      { id: "decent", label: "Decent", amount: 450_000 },
      { id: "big", label: "Big", amount: 1_200_000 },
    ],
  },
  pitch: {
    name: "Pitch", who: "Head Groundsman", icon: "leaf", color: "#7BD88F",
    desc: "Seed, feed and hours for the ground staff.",
    presets: [
      { id: "basic", label: "Basic", amount: 20_000 },
      { id: "decent", label: "Decent", amount: 40_000 },
      { id: "generous", label: "Generous", amount: 100_000 },
      { id: "lavish", label: "Lavish", amount: 240_000 },
    ],
  },
  media: {
    name: "Media", who: "Media Team", icon: "phone-portrait", color: "#9B8CFF",
    desc: "Video, socials and the club channel. Followers become fans, and sponsors pay for reach.",
    presets: [
      { id: "none", label: "Nothing", amount: 0 },
      { id: "low", label: "Some", amount: 15_000 },
      { id: "decent", label: "Decent", amount: 40_000 },
      { id: "big", label: "Big push", amount: 100_000 },
    ],
  },
  commercial: {
    name: "Commercial", who: "Commercial Manager", icon: "megaphone", color: "#FFA53D",
    desc: "Rate cards, hospitality for prospects and agency fees. More deals, and better ones.",
    presets: [
      { id: "none", label: "Nothing", amount: 0 },
      { id: "low", label: "Some", amount: 20_000 },
      { id: "decent", label: "Decent", amount: 50_000 },
      { id: "big", label: "Big", amount: 120_000 },
    ],
  },
  community: {
    name: "Community", who: "Community Officer", icon: "heart", color: "#FF8C42",
    desc: "Schools, care homes and kids' coaching. Families and core fans notice; so do grant panels.",
    presets: [
      { id: "none", label: "Nothing", amount: 0 },
      { id: "low", label: "Some", amount: 10_000 },
      { id: "decent", label: "Decent", amount: 30_000 },
      { id: "big", label: "Big", amount: 75_000 },
    ],
  },
  events: {
    name: "Events", who: "Personal Assistant", icon: "calendar", color: "#00C7BE",
    desc: "What the PA may spend putting events on. With nothing, only free events get booked.",
    presets: [
      { id: "none", label: "Nothing", amount: 0 },
      { id: "low", label: "Some", amount: 10_000 },
      { id: "decent", label: "Decent", amount: 25_000 },
      { id: "big", label: "Big", amount: 60_000 },
    ],
  },
  youth: {
    name: "Youth", who: "Head of Youth", icon: "school", color: "#A78BFA",
    desc: "Coaches, kit and travel for the academy. The kids develop faster with backing.",
    presets: [
      { id: "none", label: "Volunteers", amount: 0 },
      { id: "low", label: "Some", amount: 15_000 },
      { id: "decent", label: "Decent", amount: 40_000 },
      { id: "big", label: "Big", amount: 90_000 },
    ],
  },
};
export const BUDGET_KEYS = Object.keys(BUDGETS);

export const defaultBudgets = (rep = 60) => ({
  winBonus: "none",
  pitch: rep >= 75 ? "generous" : "decent",
  media: rep >= 70 ? "low" : "none",
  commercial: rep >= 70 ? "low" : "none",
  community: "low",
  events: "none",
  youth: rep >= 70 ? "low" : "none",
});

/**
 * Which staff chair spends each department budget (the win bonus is paid to
 * the squad, so nobody has to be in a chair for it). Mirrors ROLE_BUDGET in
 * staffSystem.js, kept here so budgets.js stays import-free of the staff code.
 */
export const BUDGET_ROLE = { pitch: "groundsman", media: "mediaOfficer", commercial: "commercialManager", community: "welfareOfficer", events: "pa", youth: "youthCoach" };

/**
 * True when nobody sits in the chair that spends this budget. An empty
 * department runs on the minimum: its budget counts as the lowest preset
 * (nothing to spend it, so nothing is spent beyond the basics) and it can't
 * be changed until someone is hired. Saves with no staff object at all are
 * left alone.
 */
export function budgetChairEmpty(state, key) {
  const role = BUDGET_ROLE[key];
  if (!role || !state?.staff || typeof state.staff !== "object") return false;
  return !state.staff[role];
}

/** 0..3 position of the chosen preset (the lowest while the chair is empty). */
export function budgetIndex(state, key) {
  const def = BUDGETS[key];
  if (budgetChairEmpty(state, key)) return 0;
  const id = state?.budgets?.[key] ?? defaultBudgets()[key];
  return Math.max(0, def.presets.findIndex((p) => p.id === id));
}

/**
 * Someone is about to sit in `role`'s empty chair: their department starts
 * from the lowest preset (what it ran on while empty) rather than silently
 * resuming whatever was set before the last person left.
 */
export function budgetsForNewChair(state, role) {
  const key = Object.keys(BUDGET_ROLE).find((k) => BUDGET_ROLE[k] === role);
  if (!key || !state || state.staff?.[role]) return state;
  return { ...state, budgets: { ...(state.budgets || defaultBudgets()), [key]: BUDGETS[key].presets[0].id } };
}

export const presetAmount = (state, key, idx) => niceMoney(BUDGETS[key].presets[idx].amount * moneyScale(state));
export const budgetAmount = (state, key) => presetAmount(state, key, budgetIndex(state, key));

/** Weekly running budgets (the win bonus is paid per win, not weekly). */
export function weeklyBudgetLines(state) {
  return BUDGET_KEYS.filter((k) => !BUDGETS[k].perWin)
    .map((k) => ({ key: k, label: `${BUDGETS[k].name} budget`, amount: budgetAmount(state, k) }))
    .filter((l) => l.amount > 0);
}

/** Match-engine strength from the win bonus (diminishing returns). */
export const WIN_BONUS_BOOST = [0, 0.35, 0.6, 0.85];
export const winBonusBoost = (state) => WIN_BONUS_BOOST[budgetIndex(state, "winBonus")];

/** Weekly families mood from the community budget (core gets half). */
export const COMMUNITY_MOOD = [0, 0.12, 0.25, 0.42];
/** Academy development speed-up from the youth budget. */
export const YOUTH_SPEED = [0, 0.12, 0.25, 0.4];
