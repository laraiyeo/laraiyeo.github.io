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
    desc: "Volunteers' expenses on event days: food, kit and travel. Events are free to put on; this keeps more helpers coming.",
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

/**
 * A cut to a win bonus the squad had got used to. Once a level has been paid
 * for WIN_BONUS_SETTLE_GAMES matches the players count on it; cutting it
 * then costs them their bonus edge altogether (not even the lower level's)
 * plus a little effort for a few games: the bigger the cut, the deeper and
 * longer the sulk (Big → None: about −0.4 for 5 games; A drink → None: about
 * −0.2 for 3), and it knocks every player's morale (winBonusMoraleHit).
 *
 * Nothing happens in the menu: the preset you pick is what the squad play the
 * NEXT game on (winBonusNextGame). The level they played their last game on
 * is the one "in force" (winBonusRecord.idx), so switching back and forth
 * before a game changes nothing, and the cut, the sulk, the morale and the
 * mail all land when that game is played (clubReducer.commitWinBonusGame).
 * Paying the old level again from the next game ends the sulk (the morale
 * knock stays).
 */
export const WIN_BONUS_SETTLE_GAMES = 4;
export function winBonusCutFor(fromIdx, toIdx) {
  const drop = (WIN_BONUS_BOOST[fromIdx] || 0) - (WIN_BONUS_BOOST[toIdx] || 0);
  if (!(drop > 0)) return null;
  return { penalty: Math.round(drop * 0.5 * 100) / 100, games: 2 + Math.round(drop * 4) };
}
/** Squad morale lost to a cut (Big → None: −9, A drink → None: −4). */
export const winBonusMoraleHit = (cut) => (cut ? Math.max(1, Math.round((cut.penalty || 0) * 20)) : 0);
/** The level the squad played their last game on (old saves: whatever is set). */
export function winBonusInForce(state) {
  const r = state?.winBonusRecord;
  return r && r.idx != null ? r.idx : budgetIndex(state, "winBonus");
}
/** The level in force has been paid long enough for the squad to count on it. */
export function winBonusSettled(state) {
  const r = state?.winBonusRecord;
  // (old saves: whatever is set has been there a while)
  if (!r || r.idx == null) return budgetIndex(state, "winBonus") > 0;
  return (r.games || 0) >= WIN_BONUS_SETTLE_GAMES;
}
/** The preset picked in the menu differs from the one the squad last played on. */
export const winBonusPending = (state) => budgetIndex(state, "winBonus") !== winBonusInForce(state);
/**
 * The next game, on the preset that's set now: { idx, was, cut, fresh,
 * restored, boost }. `fresh`: this game starts a cut's sulk; `restored`:
 * paying the old level again ends one; `cut`: the sulk this game is played
 * under (null when none); `boost`: the match-engine strength from it.
 */
export function winBonusNextGame(state) {
  const idx = budgetIndex(state, "winBonus");
  const was = winBonusInForce(state);
  let cut = state?.winBonusCut?.left > 0 ? state.winBonusCut : null;
  let fresh = null;
  let restored = false;
  if (cut && idx >= cut.from) {
    cut = null;
    restored = true;
  } else if (idx < was && (cut ? idx < cut.to : winBonusSettled(state))) {
    // A cut (or a deeper one on top of a sulk, measured from the level they were used to)
    const from = cut ? cut.from : was;
    const c = winBonusCutFor(from, idx);
    if (c) cut = fresh = { ...c, from, to: idx, left: c.games };
  }
  const sulk = cut ? cut.penalty * (cut.left / cut.games) : 0;
  return { idx, was, cut, fresh, restored, boost: (cut ? 0 : WIN_BONUS_BOOST[idx] || 0) - sulk };
}
/** What's left of a cut's sulk for the next game (0 when there's none). */
export function winBonusCutPenalty(state) {
  const c = winBonusNextGame(state).cut;
  return c ? c.penalty * (c.left / c.games) : 0;
}
/** Match-engine strength from the win bonus for the next game (a sulk: no bonus edge, and below par). */
export const winBonusBoost = (state) => winBonusNextGame(state).boost;

/** Weekly families mood from the community budget (core gets half). */
export const COMMUNITY_MOOD = [0, 0.12, 0.25, 0.42];
/** Academy development speed-up from the youth budget. */
export const YOUTH_SPEED = [0, 0.12, 0.25, 0.4];
