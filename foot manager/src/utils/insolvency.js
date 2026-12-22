/**
 * insolvency.js — a club still in the red when the season is over.
 *
 * The check runs once everything the season pays has come in (objective
 * bonuses, the awards gala, league merit and prize money, Europe: the end of
 * ADVANCE_SEASON's hooks). If the bank is still below zero the career can't go
 * on (the Continue button reads "In the red", weekFlow) until the manager
 * either
 *   • sells players straight away — quick sales to other clubs at a fair but
 *     hurried price (QUICK_SALE_RATE of their value) — until the balance is
 *     back to zero or better, or
 *   • moves on: the Job Centre, as after a dismissal, but the new board start
 *     on lower confidence (jobSecurity.resignInsolvent / INSOLVENT_START_TRUST).
 * Getting the balance above zero any other way (a normal sale on the transfer
 * screen) ends it too (settleInsolvency, after every action).
 */
import { myBalance } from "./money";
import { resignInsolvent } from "./jobSecurity";

/** A quick sale fetches this share of the player's value. */
export const QUICK_SALE_RATE = 0.75;
/** The squad can't be sold below this many senior players. */
export const MIN_SQUAD = 16;

const r10k = (v) => Math.max(10_000, Math.round(v / 10_000) * 10_000);
const myTeam = (s) => (s?.teams || []).find((t) => t.id === s?.playerTeam);
const hash = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};

/** After the season's money is in: the club in the red → the choice. Idempotent. */
export function checkInsolvency(state) {
  if (!state?.playerTeam || state.sacked || state.insolvency) return state;
  const bal = myBalance(state);
  if (bal >= 0) return state;
  return {
    ...state,
    insolvency: { season: state.currentSeason, deficit: -bal, at: Date.now() },
    mailbox: [
      {
        id: `mail_insolvent_${state.currentSeason}`,
        subject: "The club is in the red",
        body: `Every bonus and prize for the season is in, and the club is still ${fmt(-bal)} overdrawn. The board won't start a new season in debt. Either sell players straight away (other clubs will take them at about ${Math.round(QUICK_SALE_RATE * 100)}% of their value) until the account is back above zero, or move on to a new club — whose board will know how you left this one. Press Continue to decide.`,
        type: "board",
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
      ...(state.mailbox || []),
    ],
  };
}

/**
 * After every action (gameReducer): the season-end check once ADVANCE_SEASON
 * has paid everything (the outer pass, after the cup, Europe and play-off
 * hooks), and the end of it once the balance is back above zero.
 */
export function insolvencyHooks(next, action) {
  if (!next?.playerTeam) return next;
  let s = next;
  try {
    if (action?.type === "ADVANCE_SEASON" && !action._closed) s = checkInsolvency(s);
    if (s.insolvency) s = settleInsolvency(s);
  } catch (e) {
    console.warn("Insolvency check failed:", e);
  }
  return s;
}

/** Back above zero (any way): the choice is over. Cheap; runs after every action. */
export function settleInsolvency(state) {
  if (!state?.insolvency) return state;
  if (state.sacked || !state.playerTeam) return { ...state, insolvency: null };
  if (myBalance(state) < 0) return state;
  return {
    ...state,
    insolvency: null,
    mailbox: [
      {
        id: `mail_solvent_${state.currentSeason}_${state.currentWeek}`,
        subject: "Back in the black",
        body: `The sales have cleared the overdraft: the club has ${fmt(myBalance(state))} in the bank and the new season can start.`,
        type: "board",
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
      ...(state.mailbox || []),
    ],
  };
}

/** Players that can go in a quick sale (not loanees, not players out on loan), with the price. */
export function quickSaleList(state) {
  const team = myTeam(state);
  if (!team) return [];
  const squad = (team.players || []).filter((p) => !p.isLoan);
  return squad
    .filter((p) => !p.loanedOut)
    .map((p) => ({ player: p, price: r10k((p.value || 0) * QUICK_SALE_RATE) }))
    .sort((a, b) => b.price - a.price);
}

/** Why a player can't be sold quickly (null = he can). */
export function quickSaleBlock(state, playerId) {
  const team = myTeam(state);
  const p = (team?.players || []).find((x) => String(x.id) === String(playerId));
  if (!p) return "Not in the squad";
  if (p.isLoan) return "On loan here";
  if (p.loanedOut) return "Out on loan";
  const senior = (team.players || []).filter((x) => !x.isLoan && !x.loanedOut).length;
  if (senior <= MIN_SQUAD) return `The squad can't go below ${MIN_SQUAD} players`;
  return null;
}

/** The club that takes him: another club of the league (or the world), picked fairly by the player. */
function buyerFor(state, p) {
  const pool = (state.teams || []).filter((t) => t.id !== state.playerTeam && !t.guest);
  if (!pool.length) return null;
  // Clubs his level fits best, then one of them by a stable roll
  const strength = (t) => {
    const top = [...(t.players || [])].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 11);
    return top.length ? top.reduce((s, x) => s + (x.overall || 0), 0) / top.length : 60;
  };
  const near = [...pool].sort((a, b) => Math.abs(strength(a) - (p.overall || 60)) - Math.abs(strength(b) - (p.overall || 60))).slice(0, 4);
  return near[Math.floor(hash(`${p.id}_${state.currentSeason}`) * near.length)] || pool[0];
}

/** Sell one player at the quick-sale price (insolvency only). */
export function quickSell(state, playerId) {
  if (!state?.insolvency || quickSaleBlock(state, playerId)) return state;
  const team = myTeam(state);
  const p = team.players.find((x) => String(x.id) === String(playerId));
  const price = r10k((p.value || 0) * QUICK_SALE_RATE);
  const buyer = buyerFor(state, p);
  const history = (p.teamHistory || []).map((h, i, arr) =>
    i === arr.length - 1 && !h.endSeason ? { ...h, endSeason: state.currentSeason, endWeek: state.currentWeek } : h,
  );
  const moved = buyer
    ? {
        ...p,
        teamId: buyer.id,
        teamName: buyer.name,
        lastTransferSeason: state.currentSeason,
        teamHistory: [...history, { teamId: buyer.id, teamName: buyer.name, teamColor: buyer.teamColor || "", teamLogoUrl: buyer.teamLogoUrl || "", startSeason: state.currentSeason, startWeek: state.currentWeek }],
      }
    : null;
  const balance = (team.budget || 0) + price;
  const teams = state.teams.map((t) => {
    if (t.id === state.playerTeam) return { ...t, players: t.players.filter((x) => x.id !== p.id), budget: balance };
    if (buyer && t.id === buyer.id) return { ...t, players: [...(t.players || []).filter((x) => x.id !== p.id), moved], budget: (t.budget || 0) - price };
    return t;
  });
  const now = Date.now();
  return {
    ...state,
    teams,
    finances: [
      { id: `fin_quicksale_${p.id}_${now}`, type: "transfer_out", description: `Sold ${p.name} to ${buyer?.name || "another club"} (quick sale)`, amount: price, balance, week: state.currentWeek, season: state.currentSeason, timestamp: now },
      ...(state.finances || []),
    ].slice(0, 400),
    transferHistory: [
      ...(state.transferHistory || []),
      { type: "OUT", playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: price, week: state.currentWeek, season: state.currentSeason, timestamp: now, fromTeam: team.name, fromTeamId: team.id, toTeam: buyer?.name || "Another club", toTeamId: buyer?.id || null },
    ],
    mailbox: [
      {
        id: `mail_quicksale_${p.id}_${now}`,
        subject: `Player Sold: ${p.name}`,
        body: `${p.name} (${p.position}, ${p.overall} OVR) has gone to ${buyer?.name || "another club"} for ${fmt(price)} in a quick sale to clear the overdraft.`,
        type: "transfer",
        playerId: p.id,
        read: true,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: now,
      },
      ...(state.mailbox || []),
    ],
  };
}

/** Move on: the Job Centre with lower starting confidence (jobSecurity). */
export function leaveInsolvent(state) {
  if (!state?.insolvency) return state;
  return resignInsolvent(state);
}

/**
 * Automated play (tests, the play-throughs): sell the most valuable players
 * that can go until the account is clear; if that can't clear it, move on.
 */
export function autoResolveInsolvency(state) {
  let s = state;
  for (let i = 0; i < 40 && s.insolvency && myBalance(s) < 0; i++) {
    const next = quickSaleList(s).find((x) => !quickSaleBlock(s, x.player.id));
    if (!next) break;
    s = quickSell(s, next.player.id);
  }
  s = settleInsolvency(s);
  return s.insolvency ? leaveInsolvent(s) : s;
}

/** What the sales on offer could raise, and whether that clears the overdraft. */
export function insolvencyOutlook(state) {
  const team = myTeam(state);
  const deficit = Math.max(0, -(team?.budget || 0));
  const senior = (team?.players || []).filter((x) => !x.isLoan && !x.loanedOut).length;
  const sellable = Math.max(0, senior - MIN_SQUAD);
  const top = quickSaleList(state).slice(0, sellable);
  const raise = top.reduce((a, x) => a + x.price, 0);
  return { deficit, sellable, raise, canClear: raise >= deficit };
}

function fmt(n) {
  const a = Math.abs(n || 0);
  const s = a >= 1e9 ? `$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
  return n < 0 ? `-${s}` : s;
}
