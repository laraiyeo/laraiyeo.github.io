/**
 * negotiations.js — how many times a club (and player) will hear you out.
 *
 * A transfer or loan negotiation allows NEGOTIATION_TRIES offers. Each
 * rejected offer uses one; the last one shuts the door for
 * NEGOTIATION_LOCK_WEEKS weeks. The count lives in the game state, not the
 * screen, so leaving the Transfer Market (or reloading the save) doesn't
 * give you three fresh tries:
 *
 *   state.negotiations = { [playerId]: { used, at, lockUntil } }
 *     used       offers rejected so far
 *     at         absolute week (clubScale.absWeek) of the last rejection
 *     lockUntil  absolute week he will talk again (null: not locked)
 *
 * Tries left over from an earlier approach run out NEGOTIATION_FORGET_WEEKS
 * weeks after the last rejection (a fresh approach later on).
 *
 * The wage matters as much as the fee: below WAGE_FLOOR of the wage he
 * expects, the player says no whatever the fee (no overpaying the club to
 * get him on next to nothing).
 */
import { absWeek } from "./clubScale";

export const NEGOTIATION_TRIES = 3;
export const NEGOTIATION_LOCK_WEEKS = 2;
export const NEGOTIATION_FORGET_WEEKS = 6;
/** Share of the expected wage below which a player refuses outright. */
export const WAGE_FLOOR = 0.85;

export const negotiationActions = {
  NEGOTIATION_REJECTED: "NEGOTIATION_REJECTED",
};
export const isNegotiationAction = (type) => type === negotiationActions.NEGOTIATION_REJECTED;

const sid = (v) => (v == null ? "" : String(v));

/** Season and week of an absolute week. */
export const absToSeasonWeek = (abs) => ({ season: Math.floor(abs / 60), week: abs % 60 });

/** Is this record still in force at `now`? */
function live(rec, now) {
  if (!rec) return false;
  if (rec.lockUntil != null) return now < rec.lockUntil;
  return now - (rec.at ?? 0) < NEGOTIATION_FORGET_WEEKS;
}

/**
 * Where talks stand with this player:
 * { left, used, locked, lockUntil, unlockSeason, unlockWeek }.
 */
export function negotiationOf(state, playerId) {
  const now = absWeek(state);
  const rec = state?.negotiations?.[sid(playerId)];
  if (!live(rec, now)) return { left: NEGOTIATION_TRIES, used: 0, locked: false, lockUntil: null };
  const used = Math.min(NEGOTIATION_TRIES, Math.max(0, rec.used || 0));
  const locked = rec.lockUntil != null && now < rec.lockUntil;
  const at = locked ? absToSeasonWeek(rec.lockUntil) : null;
  return {
    left: locked ? 0 : NEGOTIATION_TRIES - used,
    used,
    locked,
    lockUntil: locked ? rec.lockUntil : null,
    unlockSeason: at?.season ?? null,
    unlockWeek: at?.week ?? null,
  };
}

/** "Week 14" (this season) or "Week 2 of Season 3". */
export function unlockLabel(state, n) {
  if (!n?.locked) return "";
  return n.unlockSeason === (state?.currentSeason || 1) ? `Week ${n.unlockWeek}` : `Week ${n.unlockWeek} of Season ${n.unlockSeason}`;
}

/**
 * NEGOTIATION_REJECTED { playerId }: one more offer turned down; the last
 * allowed one locks talks for NEGOTIATION_LOCK_WEEKS weeks. Stale records
 * are dropped as the map is written.
 */
export function negotiationReducer(state, action) {
  if (action?.type !== negotiationActions.NEGOTIATION_REJECTED) return state;
  const id = sid(action.payload?.playerId);
  if (!id || !state) return state;
  const now = absWeek(state);
  const cur = negotiationOf(state, id);
  if (cur.locked) return state;
  const used = cur.used + 1;
  const rec = { used, at: now, lockUntil: used >= NEGOTIATION_TRIES ? now + NEGOTIATION_LOCK_WEEKS : null };
  const kept = {};
  for (const [k, r] of Object.entries(state.negotiations || {})) if (k !== id && live(r, now)) kept[k] = r;
  kept[id] = rec;
  return { ...state, negotiations: kept };
}

/** Weekly wage a player expects by OVR (the Transfer Market's old table). */
export function tableWage(ovr) {
  if (ovr >= 85) return 200000;
  if (ovr >= 80) return 120000;
  if (ovr >= 75) return 75000;
  if (ovr >= 70) return 45000;
  if (ovr >= 65) return 25000;
  if (ovr >= 60) return 15000;
  return 8000;
}

/**
 * The weekly wage he wants to move, around what he earns now: a 10% rise, and
 * more for a player paid well under the going rate for his OVR (a third of the
 * way up to it, on a ratio scale: $3K a week with a $45K rate asks for ~$8K).
 */
export function expectedWage(player) {
  const now = Number(player?.wage) || 0;
  const rate = tableWage(player?.overall || 0);
  if (!(now > 0)) return rate;
  const want = Math.max(now * 1.1, now < rate ? Math.pow(now, 0.65) * Math.pow(rate, 0.35) : 0);
  const step = want >= 10000 ? 1000 : 100;
  return Math.ceil(want / step - 1e-6) * step; // (100000 × 1.1 is a hair over 110000)
}

/** The deal when the asking price is paid outright: the wage he asks for, three years. */
export const askingTerms = (player) => ({ wage: expectedWage(player), contract: 3 });

/** Below the floor: he won't sign on this wage, whatever the fee. */
export const wageTooLow = (player, wage) => !(Number(wage) >= expectedWage(player) * WAGE_FLOOR);

/**
 * The buy decision's score: the fee against his value and the wage against
 * what he expects. Overpaying one can't make up for the other (both capped).
 */
export function offerScore({ fee, value, wage, expected, years }) {
  const feeRatio = Math.min(1.2, (fee || 0) / Math.max(1, value || 1));
  const wageRatio = Math.min(1.25, (wage || 0) / Math.max(1, expected || 1));
  const contractBonus = (years || 0) >= 2 ? 1 : 0.7;
  return feeRatio * 0.55 + wageRatio * 0.35 + contractBonus * 0.1;
}
