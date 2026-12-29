/**
 * proCoins.js — Pro's weekly coins (config/monetization.js PRO.weeklyCoins).
 *
 * The wallet itself remembers when they were last paid (`wallet.proAt`), in
 * the same step as the coins: neither can be written without the other. The
 * payment's id is the week it falls in, and the wallet pays an id only once,
 * so turning the phone's clock back can't bring a week round again.
 */
import { PRO } from "../config/monetization";

export const WEEK_MS = 7 * 86400000;

/**
 * What to hand the wallet now: a CREDIT action, or null when nothing is due.
 * A last payment more than a week in the future means the clock was wrong when
 * it was made: the week is counted from now instead, and nothing is paid.
 */
export function weeklyCredit(wallet, now = Date.now()) {
  const last = Number(wallet?.proAt) || 0;
  if (last > now + WEEK_MS) return { type: "CREDIT", items: [], proAt: now };
  if (last && now - last < WEEK_MS) return null;
  return { type: "CREDIT", items: [{ id: `pro-week:${Math.floor(now / WEEK_MS)}`, coins: PRO.weeklyCoins }], proAt: now };
}

/** When the next ones come (ms), or null before the first. */
export const nextWeekly = (wallet) => (wallet?.proAt ? wallet.proAt + WEEK_MS : null);

/** "tomorrow", "in 4 days". */
export function untilWeekly(wallet, now = Date.now()) {
  const at = nextWeekly(wallet);
  if (!at) return "";
  const d = Math.min(7, Math.ceil((at - now) / 86400000));
  return d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
}
