/**
 * loans.js — players the manager borrows from other clubs.
 *
 *   A loan has a length ("season": to the end of this season, or "half": about
 *   half a season), a fee and a wage share. The parent club expects about 20%
 *   of the player's value for a full season, scaled by how much of the season
 *   is left, plus whatever wage it is still paying (the part of his wage you
 *   don't cover). It takes 80% of that without haggling.
 *
 *   While he is with you the player's `wage` is the share you pay, so the
 *   weekly wage bill (sum of squad wages) charges exactly that. When the loan
 *   ends he goes back to the parent club's squad on his full wage, with a mail.
 *   Loans that run to the end of the season are settled after the season's
 *   awards and before the rollover; half-season loans end after their last week.
 *
 *   Old saves: a player with `isLoan` and no loan record goes back to the club
 *   he came from (his `teamId`, else his previous team-history entry) at the
 *   next season end, or is released if that club is not in the game.
 *
 * Loans out (second half of this file): the manager lists a player, league
 * clubs that would give him minutes send offers by mail over the following
 * weeks, and the listing comes off the market when its window runs out with
 * no offer accepted. An accepted offer moves the player to the borrowing
 * club's squad (he plays for them) with a `loanOut` record; he comes back
 * when the loan ends (half-season loans after their last week, season loans
 * at the season end, before the rollover).
 */
import { getSeasonLength } from "./weekFlow";
import { BADGE_TIERS, BADGE_DEFINITIONS, normalizeBadgeLevel } from "./badgeSystem";

export const loanActions = {
  LOAN_IN_PLAYER: "LOAN_IN_PLAYER",
  LIST_FOR_LOAN: "LIST_FOR_LOAN",
  CANCEL_LOAN_LISTING: "CANCEL_LOAN_LISTING",
  RESPOND_LOAN_OFFER: "RESPOND_LOAN_OFFER",
};
const LOAN_ACTION_TYPES = new Set(Object.values(loanActions));
export const isLoanAction = (type) => LOAN_ACTION_TYPES.has(type);

export const LOAN_EXPECTED_SHARE = 0.2; // of value, for a full season
export const LOAN_ACCEPT_RATIO = 0.8; // of the expected fee: accepted outright
export const MIN_WAGE_SHARE = 0.25;
export const MAX_LOANS_IN = 5;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** When a loan of this length that starts now would end. */
export function loanEnd(state, length = "season") {
  const len = getSeasonLength(state);
  const week = state?.currentWeek || 1;
  const season = state?.currentSeason || 1;
  if (length === "half") {
    const endWeek = week + Math.ceil(len / 2) - 1;
    if (endWeek < len) return { length: "half", endSeason: season, endWeek, weeks: endWeek - week + 1, seasonWeeks: len };
  }
  return { length: "season", endSeason: season, endWeek: null, weeks: Math.max(1, len - week + 1), seasonWeeks: len };
}

/**
 * What the parent club wants for a loan.
 * @returns {{ expectedFee, safeFee, weeklyWage, parentWageCost, weeks, endSeason, endWeek, length }}
 */
export function loanAsk(player, state, { length = "season", wageShare = 1 } = {}) {
  const e = loanEnd(state, length);
  const share = clamp(Number(wageShare) || 1, MIN_WAGE_SHARE, 1);
  const wage = player?.wage || 0;
  const base = (player?.value || 0) * LOAN_EXPECTED_SHARE * clamp(e.weeks / e.seasonWeeks, 0.25, 1);
  const parentWageCost = Math.round(wage * (1 - share) * e.weeks);
  const expectedFee = Math.round(base + parentWageCost);
  return {
    ...e,
    wageShare: share,
    expectedFee,
    safeFee: Math.round(expectedFee * LOAN_ACCEPT_RATIO),
    weeklyWage: Math.round(wage * share),
    parentWageCost,
  };
}

/** Loanees currently in the manager's squad. */
export const loanedIn = (state) =>
  (state?.teams?.find((t) => t.id === state.playerTeam)?.players || []).filter((p) => p.isLoan);

const closeHistory = (hist, state) =>
  (hist || []).map((h, i, arr) =>
    i === arr.length - 1 && !h.endSeason ? { ...h, endSeason: state.currentSeason, endWeek: state.currentWeek } : h,
  );

const historyEntry = (team, state, extra = {}) => ({
  teamId: team?.id,
  teamName: team?.name || "Unknown",
  teamColor: team?.teamColor || "",
  teamLogoUrl: team?.teamLogoUrl || "",
  startSeason: state.currentSeason,
  startWeek: state.currentWeek,
  ...extra,
});

const mailItem = (state, id, subject, body, extra = {}) => ({
  id: `${id}_${state.currentSeason}_${state.currentWeek}_${Math.random().toString(36).slice(2, 7)}`,
  subject,
  body,
  type: "loan",
  read: false,
  week: state.currentWeek,
  season: state.currentSeason,
  timestamp: Date.now(),
  ...extra,
});

const money = (n) => `$${((n || 0) / 1e6).toFixed(n && n < 1e6 ? 2 : 1)}M`;

/**
 * LOAN_IN_PLAYER { player, fee, wageShare?, length? }: the player leaves the
 * parent club's squad for yours; only the fee is charged up front.
 */
export function loanReducer(state, action) {
  if (action.type === loanActions.LIST_FOR_LOAN) return listForLoan(state, action.payload?.playerId);
  if (action.type === loanActions.CANCEL_LOAN_LISTING) return cancelLoanListing(state, action.payload?.playerId);
  if (action.type === loanActions.RESPOND_LOAN_OFFER) return respondLoanOffer(state, action.payload || {});
  if (action.type !== loanActions.LOAN_IN_PLAYER) return state;
  const { player, fee = 0, wageShare = 1, length = "season" } = action.payload || {};
  const me = state.teams?.find((t) => t.id === state.playerTeam);
  if (!player || !me || me.players.some((p) => p.id === player.id)) return state;
  const ask = loanAsk(player, state, { length, wageShare });
  const parentId = player.teamId != null ? String(player.teamId) : null;
  const parent = state.teams.find((t) => String(t.id) === parentId);
  const fullWage = player.wage || 0;
  const loanee = {
    ...player,
    teamId: state.playerTeam,
    isLoan: true,
    loanFee: fee,
    wage: ask.weeklyWage,
    loan: {
      parentId,
      parentName: parent?.name || player.teamName || "his club",
      fee,
      wageShare: ask.wageShare,
      fullWage,
      startSeason: state.currentSeason,
      startWeek: state.currentWeek,
      endSeason: ask.endSeason,
      endWeek: ask.endWeek,
    },
    teamHistory: [...closeHistory(player.teamHistory, state), historyEntry(me, state, { loan: true })],
  };
  const until = ask.endWeek ? `week ${ask.endWeek}` : "the end of the season";
  return {
    ...state,
    teams: state.teams.map((t) => {
      if (t.id === me.id) return { ...t, players: [...t.players, loanee], budget: (t.budget || 0) - fee };
      if (parent && t.id === parent.id) return { ...t, players: t.players.filter((p) => p.id !== player.id) };
      return t;
    }),
    finances: [
      {
        id: `fin_loan_in_${player.id}_${Date.now()}`,
        type: "transfer_in",
        description: `Loan fee: ${player.name} (until ${until})`,
        amount: -fee,
        balance: (me.budget || 0) - fee,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
      ...(state.finances || []),
    ],
    transferHistory: [
      ...(state.transferHistory || []),
      {
        type: "IN",
        loan: true,
        playerName: player.name,
        playerId: player.id,
        position: player.position,
        overall: player.overall,
        age: player.age,
        amount: fee,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
        fromTeam: loanee.loan.parentName,
        fromTeamId: parentId,
        toTeam: me.name,
        toTeamId: me.id,
      },
    ],
    mailbox: [
      mailItem(
        state,
        `mail_loan_in_${player.id}`,
        `Loan Complete: ${player.name}`,
        `${player.name} (${player.position}, ${player.overall} OVR) has joined on loan from ${loanee.loan.parentName} until ${until}. ` +
          `Fee ${money(fee)}; you pay ${Math.round(ask.wageShare * 100)}% of his wage (${money(ask.weeklyWage)} a week). He can't be sold while he's here.`,
        {
          playerId: player.id,
          data: {
            kind: "loanIn",
            playerId: player.id,
            player: playerSnapLite(player),
            fee,
            wageShare: ask.wageShare,
            weeklyWage: ask.weeklyWage,
            until,
            from: parent ? { id: parent.id, name: parent.name, color: parent.teamColor || "", logo: parent.teamLogoUrl || "" } : { name: loanee.loan.parentName },
          },
        },
      ),
      ...(state.mailbox || []),
    ].slice(0, 200),
  };
}

/** Is this loanee's spell over? */
function loanIsDue(p, state, seasonEnd) {
  const l = p.loan;
  if (!l) return seasonEnd; // legacy loan: ends with the season
  if (state.currentSeason > l.endSeason) return true;
  if (seasonEnd) return state.currentSeason >= l.endSeason;
  return l.endWeek != null && state.currentSeason === l.endSeason && state.currentWeek > l.endWeek;
}

/** Club a (possibly legacy) loanee belongs to. */
function parentOf(p, state) {
  if (p.loan?.parentId != null) return state.teams.find((t) => String(t.id) === String(p.loan.parentId)) || null;
  const byTeam = p.teamId != null && p.teamId !== state.playerTeam ? state.teams.find((t) => String(t.id) === String(p.teamId)) : null;
  if (byTeam) return byTeam;
  const hist = (p.teamHistory || []).filter((h) => h.teamId != null && h.teamId !== state.playerTeam);
  const last = hist[hist.length - 1];
  return last ? state.teams.find((t) => String(t.id) === String(last.teamId)) || null : null;
}

/**
 * Send back every loanee whose spell is over. `seasonEnd` settles all loans
 * running to the end of the current season (and legacy loans).
 */
export function endLoans(state, { seasonEnd = false } = {}) {
  if (!state?.playerTeam) return state;
  return endLoansIn(endLoansOut(state, { seasonEnd }), { seasonEnd });
}

function endLoansIn(state, { seasonEnd = false } = {}) {
  const me = state?.teams?.find((t) => t.id === state.playerTeam);
  if (!me) return state;
  const due = me.players.filter((p) => p.isLoan && loanIsDue(p, state, seasonEnd));
  if (!due.length) return state;
  const dueIds = new Set(due.map((p) => p.id));
  const back = {}; // parent team id -> returning players
  const mails = [];
  const history = [];
  due.forEach((p) => {
    const parent = parentOf(p, state);
    const apps = p.statistics?.[state.currentSeason]?.appearances;
    if (parent) {
      const { isLoan, loan, loanFee, ...rest } = p;
      (back[parent.id] = back[parent.id] || []).push({
        ...rest,
        wage: loan?.fullWage ?? p.wage,
        teamId: parent.id,
        teamName: parent.name,
        teamHistory: [...closeHistory(p.teamHistory, state), historyEntry(parent, state)],
      });
    }
    const where = parent?.name || p.loan?.parentName || "his club";
    mails.push(
      mailItem(
        state,
        `mail_loan_end_${p.id}`,
        `Loan ended: ${p.name}`,
        parent || p.loan
          ? `${p.name}'s loan is over and he has gone back to ${where}${apps ? ` after ${apps} appearance${apps === 1 ? "" : "s"} for you` : ""}. His wage is off your books.`
          : `${p.name}'s loan is over. His parent club could not be traced, so he has been released from your squad.`,
        {
          playerId: p.id,
          data: {
            kind: "loanEnd",
            playerId: p.id,
            player: playerSnapLite(p),
            to: parent ? { id: parent.id, name: parent.name, color: parent.teamColor || "", logo: parent.teamLogoUrl || "" } : { name: where },
            apps: apps || 0,
            goals: p.statistics?.[state.currentSeason]?.goals || 0,
            assists: p.statistics?.[state.currentSeason]?.assists || 0,
          },
        },
      ),
    );
    history.push({
      type: "OUT",
      loan: true,
      playerName: p.name,
      playerId: p.id,
      position: p.position,
      overall: p.overall,
      age: p.age,
      amount: 0,
      week: state.currentWeek,
      season: state.currentSeason,
      timestamp: Date.now(),
      fromTeam: me.name,
      fromTeamId: me.id,
      toTeam: where,
      toTeamId: parent?.id ?? null,
    });
  });
  return {
    ...state,
    teams: state.teams.map((t) => {
      // Saved lineups resolve ids against the squad, so a departed loanee just drops out
      if (t.id === me.id) return { ...t, players: t.players.filter((p) => !dueIds.has(p.id)) };
      const returning = back[t.id];
      if (!returning) return t;
      // Old saves left the player in the parent squad too; never duplicate him
      const have = new Set(t.players.map((p) => p.id));
      return {
        ...t,
        players: [
          ...t.players.map((p) => returning.find((r) => r.id === p.id) || p),
          ...returning.filter((r) => !have.has(r.id)),
        ],
      };
    }),
    transferHistory: [...(state.transferHistory || []), ...history],
    mailbox: [...mails, ...(state.mailbox || [])].slice(0, 200),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Loans out
// ─────────────────────────────────────────────────────────────────────────────
//
// Listings live in `state.loanedPlayers` (the field older saves already have):
//   { playerId, playerName, position, overall, listedSeason, listedWeek,
//     listedAbs, expiresAbs, windowWeeks, nextOfferAbs, active, status,
//     offers: [{ id, teamId, teamName, teamColor, teamLogoUrl, length, fee,
//                wageShare, endWeek, abs, status }] }
// status: "listed" | "accepted" | "expired" | "cancelled" | "season_end".
// While a player is out on loan he sits in the borrowing club's squad with
//   loanOut: { parentId, parentName, borrowerId, borrowerName, fee, wageShare,
//              fullWage, startSeason, startWeek, endSeason, endWeek, length }
// where wageShare is the part of his wage the borrower pays; the manager's
// club pays the rest each week.

export const MAX_LOANS_OUT = 5;
const absOf = (s) => (s?.currentSeason || 1) * 60 + (s?.currentWeek || 1);
const STARTERS = { GK: 1, DEF: 4, MID: 4, FWD: 2 };
const playerMine = (state, id) => state.teams?.find((t) => t.id === state.playerTeam)?.players?.find((p) => String(p.id) === String(id)) || null;
const isLive = (l) => l && l.active && !l.onLoan && (l.status == null || l.status === "listed");

/** He is the club's only available goalkeeper: letting him go would leave nobody in goal. */
export function isLastKeeper(state, player) {
  if (!player || player.position !== "GK") return false;
  const me = state?.teams?.find((t) => t.id === state.playerTeam);
  return !(me?.players || []).some((p) => p.position === "GK" && !p.loanedOut && String(p.id) !== String(player.id));
}

/** Every player of the manager's club currently out on loan, with his borrowing club. */
export function loanedOut(state) {
  const out = [];
  for (const t of state?.teams || []) {
    if (t.id === state.playerTeam) continue;
    for (const p of t.players || []) if (p.loanOut && String(p.loanOut.parentId) === String(state.playerTeam)) out.push({ player: p, team: t });
  }
  return out;
}

/** The live listing for a player, if any. */
export function loanListing(state, playerId) {
  return (state?.loanedPlayers || []).find((l) => String(l.playerId) === String(playerId) && isLive(l)) || null;
}

/**
 * League clubs that would give this player minutes, best fit first:
 * he would get into their starting XI (or be close to it) at his position.
 */
export function loanSuitors(state, player) {
  if (!player) return [];
  const pos = player.position || "MID";
  const need = STARTERS[pos] || 3;
  const out = [];
  for (const t of state?.teams || []) {
    if (t.id === state.playerTeam || t.guest || !(t.players || []).length) continue;
    if ((t.players || []).length >= 32) continue;
    const at = t.players.filter((p) => (p.position || "MID") === pos).map((p) => p.overall || 50).sort((a, b) => b - a);
    const bar = at.length >= need ? at[need - 1] : 0; // the worst current starter
    const gap = (player.overall || 50) - bar;
    // Young players with growth in them are worth a punt a few points below the bar
    const youth = (player.age || 25) <= 21 ? 3 : 0;
    if (gap + youth >= -2) out.push({ team: t, fit: gap + youth });
  }
  return out.sort((a, b) => b.fit - a.fit);
}

/** Can this player be listed now? @returns {{ ok, reason?, windowWeeks? }} */
export function canListForLoan(state, player) {
  if (!player) return { ok: false, reason: "Player not found." };
  if (player.isLoan) return { ok: false, reason: "He is on loan to you from another club." };
  if (loanListing(state, player.id)) return { ok: false, reason: "Already listed." };
  if (isLastKeeper(state, player)) return { ok: false, reason: "He's your only goalkeeper: sign or promote another keeper before loaning him out." };
  if (loanedOut(state).length >= MAX_LOANS_OUT) return { ok: false, reason: `You can only have ${MAX_LOANS_OUT} players out on loan.` };
  const left = getSeasonLength(state) - (state.currentWeek || 1);
  if (left < 3) return { ok: false, reason: "Too late in the season: clubs won't take a loan for the last couple of weeks." };
  const suitors = loanSuitors(state, player).length;
  const base = suitors >= 6 ? 2 : suitors >= 3 ? 3 : suitors >= 1 ? 4 : 5;
  return { ok: true, windowWeeks: Math.max(1, Math.min(base, left - 1)), suitors };
}

/** Normalise an old-save listing (no expiry) so the weekly tick can run it. */
function normalizeListing(l, state) {
  if (!l || l.expiresAbs != null || !l.active || l.onLoan) return l;
  const listedAbs = (l.listedSeason || state.currentSeason) * 60 + (l.listedWeek || state.currentWeek);
  const windowWeeks = clamp((l.offerWeek || l.listedWeek || 0) - (l.listedWeek || 0), 2, 5);
  // Old listings never got offers: give them a fair window from now
  const expiresAbs = Math.max(listedAbs + windowWeeks, absOf(state) + 2);
  return { ...l, listedAbs, windowWeeks, expiresAbs, nextOfferAbs: absOf(state), status: "listed", offers: Array.isArray(l.offers) ? l.offers : [] };
}

function listForLoan(state, playerId) {
  const p = playerMine(state, playerId);
  const check = canListForLoan(state, p);
  if (!check.ok) return state;
  const now = absOf(state);
  const firstOffer = now + 1 + Math.floor(Math.random() * Math.max(1, check.windowWeeks - 1));
  const listing = {
    playerId: p.id,
    playerName: p.name,
    position: p.position,
    overall: p.overall,
    listedSeason: state.currentSeason,
    listedWeek: state.currentWeek,
    listedAbs: now,
    windowWeeks: check.windowWeeks,
    expiresAbs: now + check.windowWeeks,
    nextOfferAbs: firstOffer,
    offers: [],
    active: true,
    status: "listed",
  };
  return {
    ...state,
    // Earlier (closed) listings for the same player are dropped
    loanedPlayers: [listing, ...(state.loanedPlayers || []).filter((l) => String(l.playerId) !== String(p.id) || l.onLoan)].slice(0, 60),
  };
}

function cancelLoanListing(state, playerId) {
  const l = loanListing(state, playerId);
  if (!l) return state;
  return {
    ...state,
    loanedPlayers: (state.loanedPlayers || []).map((x) =>
      x === l ? { ...x, active: false, status: "cancelled", offers: (x.offers || []).map((o) => (o.status === "pending" ? { ...o, status: "withdrawn" } : o)) } : x,
    ),
  };
}

/** Weeks left before the listing comes off the market (0 = this week is the last). */
export function listingWeeksLeft(state, l) {
  const n = normalizeListing(l, state);
  return n?.expiresAbs != null ? Math.max(0, n.expiresAbs - absOf(state)) : 0;
}

/** Terms a club offers for a listed player. */
function makeOffer(state, player, team, fit) {
  const len = getSeasonLength(state);
  const weeksLeft = Math.max(1, len - (state.currentWeek || 1) + 1);
  const half = weeksLeft >= 10 && Math.random() < 0.4;
  const endWeek = half ? Math.min(len - 1, (state.currentWeek || 1) + Math.ceil(weeksLeft / 2)) : null;
  const weeks = half ? endWeek - (state.currentWeek || 1) + 1 : weeksLeft;
  const frac = clamp(weeks / len, 0.2, 1);
  const keen = clamp(0.45 + fit * 0.05 + Math.random() * 0.25, 0.3, 1);
  const fee = Math.round(((player.value || 0) * LOAN_EXPECTED_SHARE * frac * keen) / 1000) * 1000;
  const wageShare = [0.5, 0.75, 1, 1][Math.floor(Math.random() * 4)];
  return {
    id: `lo_${player.id}_${team.id}_${absOf(state)}_${Math.random().toString(36).slice(2, 6)}`,
    teamId: team.id,
    teamName: team.name,
    teamColor: team.teamColor || "",
    teamLogoUrl: team.teamLogoUrl || "",
    length: half ? "half" : "season",
    endWeek,
    weeks,
    fee,
    wageShare,
    abs: absOf(state),
    status: "pending",
  };
}

const lengthText = (o) => (o.length === "half" && o.endWeek ? `until week ${o.endWeek}` : "until the end of the season");

/**
 * Weekly tick for loans out (run after ADVANCE_WEEK): new offers by mail,
 * listings that run out come off the market, and the manager's share of the
 * wages of players out on loan is paid.
 */
export function loansOutWeek(state) {
  if (!state?.playerTeam) return state;
  const list = state.loanedPlayers || [];
  const out = loanedOut(state);
  if (!list.some((l) => l.active && !l.onLoan) && !out.length) return state;
  const now = absOf(state);
  const mails = [];
  let changed = false;
  const loanedPlayers = list.map((raw) => {
    if (!raw?.active || raw.onLoan) return raw;
    let l = normalizeListing(raw, state);
    if (l !== raw) changed = true;
    const p = playerMine(state, l.playerId);
    if (!p) {
      changed = true;
      return { ...l, active: false, status: "cancelled" };
    }
    const pending = (l.offers || []).filter((o) => o.status === "pending");
    if (now >= l.expiresAbs) {
      changed = true;
      const had = (l.offers || []).length;
      mails.push(
        mailItem(
          state,
          `mail_loan_expired_${p.id}`,
          `Off the loan list: ${p.name}`,
          had
            ? `Nobody's offer for ${p.name} was accepted in time, so he has been taken off the loan list and stays with the squad. ${pending.length ? `${pending.length} offer${pending.length === 1 ? "" : "s"} lapsed.` : ""}`.trim()
            : `No club came in for ${p.name} in ${l.windowWeeks} week${l.windowWeeks === 1 ? "" : "s"} on the loan list, so he has been taken off it and stays with the squad.`,
          { playerId: p.id, data: { kind: "loanListing", status: "expired", playerId: p.id, player: playerSnapLite(p), offers: (l.offers || []).map(offerSnap), windowWeeks: l.windowWeeks } },
        ),
      );
      return { ...l, active: false, status: "expired", offers: (l.offers || []).map((o) => (o.status === "pending" ? { ...o, status: "lapsed" } : o)) };
    }
    if (now < (l.nextOfferAbs ?? now)) return l;
    // Offers arrive: usually one, occasionally two; the last week always brings one if anyone fits
    const asked = new Set((l.offers || []).map((o) => String(o.teamId)));
    const suitors = loanSuitors(state, p).filter((x) => !asked.has(String(x.team.id)));
    const lastWeek = now >= l.expiresAbs - 1;
    const roll = Math.random();
    const n = !suitors.length ? 0 : lastWeek && !pending.length ? 1 : roll < 0.65 ? 1 : roll < 0.85 ? 2 : 0;
    changed = true;
    const pool = suitors.slice(0, 6).sort(() => Math.random() - 0.5);
    const fresh = pool.slice(0, n).map((x) => makeOffer(state, p, x.team, x.fit));
    if (fresh.length) {
      mails.push(
        mailItem(
          state,
          `mail_loan_offer_${p.id}`,
          fresh.length > 1 ? `${fresh.length} loan offers for ${p.name}` : `Loan offer for ${p.name}`,
          fresh
            .map((o) => `${o.teamName} want ${p.name} on loan ${lengthText(o)}: ${money(o.fee)} fee, paying ${Math.round(o.wageShare * 100)}% of his wages.`)
            .join("\n") + `\n\nAccept or turn ${fresh.length > 1 ? "them" : "it"} down below, or in Team Management. The listing closes in ${Math.max(0, l.expiresAbs - now)} week${l.expiresAbs - now === 1 ? "" : "s"}.`,
          { playerId: p.id, data: { kind: "loanOffer", playerId: p.id, player: playerSnapLite(p), offerIds: fresh.map((o) => o.id), offers: fresh.map(offerSnap) } },
        ),
      );
    }
    return { ...l, offers: [...(l.offers || []), ...fresh], nextOfferAbs: now + 1 };
  });

  let s = changed ? { ...state, loanedPlayers } : state;
  // The manager's share of loaned-out wages
  const owed = out.reduce((sum, { player }) => sum + Math.round((player.loanOut?.fullWage ?? player.wage ?? 0) * (1 - (player.loanOut?.wageShare ?? 1))), 0);
  if (owed > 0) {
    const me = s.teams.find((t) => t.id === s.playerTeam);
    s = {
      ...s,
      teams: s.teams.map((t) => (t.id === me.id ? { ...t, budget: (t.budget || 0) - owed } : t)),
      finances: [
        { id: `fin_loanwages_${s.currentSeason}_${s.currentWeek}_${Date.now()}`, type: "wage", description: "Wages of players out on loan (your share)", amount: -owed, balance: (me.budget || 0) - owed, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now() },
        ...(s.finances || []),
      ].slice(0, 400),
    };
  }
  if (mails.length) s = { ...s, mailbox: [...mails, ...(s.mailbox || [])].slice(0, 200) };
  return s;
}

const offerSnap = (o) => ({ id: o.id, teamId: o.teamId, teamName: o.teamName, teamColor: o.teamColor, teamLogoUrl: o.teamLogoUrl, length: o.length, endWeek: o.endWeek, fee: o.fee, wageShare: o.wageShare, status: o.status });
const playerSnapLite = (p) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, value: p.value, wage: p.wage });

/** RESPOND_LOAN_OFFER { playerId, offerId, accept } */
function respondLoanOffer(state, { playerId, offerId, accept }) {
  const l = loanListing(state, playerId);
  const offer = l?.offers?.find((o) => o.id === offerId && o.status === "pending");
  if (!offer) return state;
  if (!accept) {
    return {
      ...state,
      loanedPlayers: state.loanedPlayers.map((x) => (x === l ? { ...x, offers: x.offers.map((o) => (o.id === offerId ? { ...o, status: "rejected" } : o)) } : x)),
    };
  }
  const p = playerMine(state, playerId);
  const me = state.teams.find((t) => t.id === state.playerTeam);
  const borrower = state.teams.find((t) => String(t.id) === String(offer.teamId));
  if (!p || !me || !borrower || loanedOut(state).length >= MAX_LOANS_OUT || isLastKeeper(state, p)) return state;
  const len = getSeasonLength(state);
  const endWeek = offer.length === "half" && offer.endWeek && offer.endWeek < len ? offer.endWeek : null;
  const loanee = {
    ...p,
    teamId: borrower.id,
    teamName: borrower.name,
    // AI clubs never sell a player twice in a season: keeps a loanee from being sold on
    lastTransferSeason: state.currentSeason,
    loanOut: {
      parentId: me.id,
      parentName: me.name,
      borrowerId: borrower.id,
      borrowerName: borrower.name,
      fee: offer.fee,
      wageShare: offer.wageShare,
      fullWage: p.wage || 0,
      startSeason: state.currentSeason,
      startWeek: state.currentWeek,
      endSeason: state.currentSeason,
      endWeek,
      length: endWeek ? "half" : "season",
      // Snapshot for the "back from loan" report (OVR / badge progress)
      startOverall: p.overall ?? null,
      startBadges: badgeSnap(p),
    },
    teamHistory: [...closeHistory(p.teamHistory, state), historyEntry(borrower, state, { loan: true })],
  };
  const until = endWeek ? `week ${endWeek}` : "the end of the season";
  return {
    ...state,
    teams: state.teams.map((t) => {
      if (t.id === me.id) return { ...t, players: t.players.filter((x) => x.id !== p.id), budget: (t.budget || 0) + offer.fee };
      if (t.id === borrower.id) return { ...t, players: [...t.players, loanee], budget: (t.budget || 0) - offer.fee };
      return t;
    }),
    loanedPlayers: state.loanedPlayers.map((x) =>
      x === l
        ? {
            ...x,
            active: false,
            status: "accepted",
            loanedTo: borrower.name,
            loanedToId: borrower.id,
            offers: x.offers.map((o) => (o.id === offerId ? { ...o, status: "accepted" } : o.status === "pending" ? { ...o, status: "declined" } : o)),
          }
        : x,
    ),
    finances: offer.fee
      ? [
          { id: `fin_loan_out_${p.id}_${Date.now()}`, type: "loan_income", description: `Loan fee: ${p.name} to ${borrower.name} (until ${until})`, amount: offer.fee, balance: (me.budget || 0) + offer.fee, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now() },
          ...(state.finances || []),
        ].slice(0, 400)
      : state.finances,
    transferHistory: [
      ...(state.transferHistory || []),
      { type: "OUT", loan: true, playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: offer.fee, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), fromTeam: me.name, fromTeamId: me.id, toTeam: borrower.name, toTeamId: borrower.id },
    ],
    mailbox: [
      mailItem(
        state,
        `mail_loan_out_${p.id}`,
        `Loan agreed: ${p.name} joins ${borrower.name}`,
        `${p.name} has joined ${borrower.name} on loan until ${until}. They paid ${money(offer.fee)} and cover ${Math.round(offer.wageShare * 100)}% of his wages${offer.wageShare < 1 ? ` (you pay ${money(Math.round((p.wage || 0) * (1 - offer.wageShare)))} a week)` : ""}. He comes back to you when the loan ends.`,
        { playerId: p.id, data: { kind: "loanOut", playerId: p.id, player: playerSnapLite(p), offer: offerSnap({ ...offer, status: "accepted" }), until } },
      ),
      ...(state.mailbox || []),
    ].slice(0, 200),
  };
}

/** A player's badges as { id: "bronze" | "silver" | "gold" | "diamond" }. */
function badgeSnap(p) {
  const out = {};
  for (const [id, lvl] of Object.entries(p?.badges || {})) {
    const n = normalizeBadgeLevel(lvl);
    if (n) out[id] = n;
  }
  return out;
}

const tierName = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "");

/**
 * How a player got on while out on loan: OVR then and now, and the badges he
 * earned or upgraded. `start` is { overall, badges? } (badges null/undefined =
 * not known, e.g. a loan agreed in an old save: the badge part is left out).
 * @returns {{ ovrFrom, ovrTo, ovrChange, badges: Array<{ id, name, icon, from, to, upgraded }> | null } | null}
 */
export function loanProgress(start, p) {
  if (!start || start.overall == null || !p) return null;
  const ovrFrom = start.overall;
  const ovrTo = p.overall ?? ovrFrom;
  let badges = null;
  if (start.badges && typeof start.badges === "object") {
    badges = [];
    for (const [id, to] of Object.entries(badgeSnap(p))) {
      const from = normalizeBadgeLevel(start.badges[id]);
      if (BADGE_TIERS.indexOf(to) > (from ? BADGE_TIERS.indexOf(from) : -1)) {
        const def = BADGE_DEFINITIONS[id];
        badges.push({ id, name: def?.name || id, icon: def?.icon || "", from: from || null, to, upgraded: !!from });
      }
    }
    badges.sort((a, b) => BADGE_TIERS.indexOf(b.to) - BADGE_TIERS.indexOf(a.to));
  }
  return { ovrFrom, ovrTo, ovrChange: ovrTo - ovrFrom, badges };
}

/** The sentence(s) the "back from loan" mail adds about his progress. */
export function loanProgressText(pr, name = "He") {
  if (!pr) return "";
  const first = String(name).split(" ").slice(-1)[0] || "He";
  const ovr =
    pr.ovrChange > 0
      ? `${first} has come back a better player: ${pr.ovrFrom} → ${pr.ovrTo} OVR (+${pr.ovrChange}).`
      : pr.ovrChange < 0
        ? `${first}'s overall dropped while he was away: ${pr.ovrFrom} → ${pr.ovrTo} OVR (${pr.ovrChange}).`
        : `${first}'s overall is unchanged at ${pr.ovrTo} OVR.`;
  if (!pr.badges) return ovr;
  if (!pr.badges.length) return `${ovr} No new badges.`;
  const gained = pr.badges.filter((b) => !b.upgraded);
  const upgraded = pr.badges.filter((b) => b.upgraded);
  const parts = [ovr];
  if (gained.length) parts.push(`New badge${gained.length === 1 ? "" : "s"}: ${gained.map((b) => `${b.name} (${tierName(b.to)})`).join(", ")}.`);
  if (upgraded.length) parts.push(`Upgraded: ${upgraded.map((b) => `${b.name} (${tierName(b.from)} → ${tierName(b.to)})`).join(", ")}.`);
  return parts.join(" ");
}

/** Loan-start snapshot for a returning player (old saves: the listing's OVR, badges unknown). */
function loanStartOf(state, p) {
  const l = p.loanOut || {};
  if (l.startOverall != null) return { overall: l.startOverall, badges: l.startBadges || null };
  const listing = (state.loanedPlayers || []).find((x) => String(x.playerId) === String(p.id) && x.status === "accepted" && x.overall != null);
  return listing ? { overall: listing.overall, badges: null } : null;
}

/** Is a loaned-out player's spell over? */
function loanOutDue(p, state, seasonEnd) {
  const l = p.loanOut;
  if (state.currentSeason > l.endSeason) return true;
  if (seasonEnd) return state.currentSeason >= l.endSeason;
  return l.endWeek != null && state.currentSeason === l.endSeason && state.currentWeek > l.endWeek;
}

/**
 * Bring loaned-out players home when their loan is over. At the season end
 * every loan out ends, open listings close and old-save "loaned out" flags
 * (players who never actually left) are cleared.
 */
export function endLoansOut(state, { seasonEnd = false } = {}) {
  const me = state?.teams?.find((t) => t.id === state.playerTeam);
  if (!me) return state;
  const out = loanedOut(state);
  const due = out.filter(({ player }) => loanOutDue(player, state, seasonEnd));
  // Bought back while out on loan: he's already home, just drop the record
  const homeIds = new Set(me.players.filter((p) => p.loanOut).map((p) => p.id));
  const legacy = seasonEnd ? me.players.filter((p) => p.loanedOut) : [];
  const openListings = seasonEnd ? (state.loanedPlayers || []).filter((l) => l.active && !l.onLoan) : [];
  const legacyOnLoan = seasonEnd ? (state.loanedPlayers || []).filter((l) => l.active && l.onLoan) : [];
  if (!due.length && !homeIds.size && !legacy.length && !openListings.length && !legacyOnLoan.length) return state;

  const dueIds = new Set(due.map((d) => d.player.id));
  const mails = [];
  const history = [];
  const back = due.map(({ player: p, team }) => {
    const { loanOut, ...rest } = p;
    const apps = p.statistics?.[state.currentSeason]?.appearances;
    const progress = loanProgress(loanStartOf(state, p), p);
    const progressText = loanProgressText(progress, p.name);
    mails.push(
      mailItem(
        state,
        `mail_loan_back_${p.id}`,
        `Back from loan: ${p.name}`,
        `${p.name}'s loan at ${team.name} is over and he has rejoined the squad${apps ? ` (${apps} appearance${apps === 1 ? "" : "s"} this season)` : ""}. His full wage is back on your books.${progressText ? `\n\n${progressText}` : ""}`,
        { playerId: p.id, data: { kind: "loanReturn", playerId: p.id, player: playerSnapLite(p), from: { id: team.id, name: team.name, color: team.teamColor || "", logo: team.teamLogoUrl || "" }, apps: apps || 0, goals: p.statistics?.[state.currentSeason]?.goals || 0, assists: p.statistics?.[state.currentSeason]?.assists || 0, progress } },
      ),
    );
    history.push({ type: "IN", loan: true, loanReturn: true, playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: 0, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), fromTeam: team.name, fromTeamId: team.id, toTeam: me.name, toTeamId: me.id });
    return {
      ...rest,
      wage: loanOut?.fullWage ?? p.wage,
      teamId: me.id,
      teamName: me.name,
      teamHistory: [...closeHistory(p.teamHistory, state), historyEntry(me, state)],
    };
  });
  const legacyIds = new Set(legacy.map((p) => p.id));
  legacy.forEach((p) =>
    mails.push(mailItem(state, `mail_loan_back_${p.id}`, `Back from loan: ${p.name}`, `${p.name}'s loan${p.loanedTo ? ` at ${p.loanedTo}` : ""} is over and he is available for selection again.`, { playerId: p.id })),
  );
  if (openListings.length)
    mails.push(
      mailItem(
        state,
        "mail_loan_list_closed",
        "Loan list closed for the summer",
        `The season is over, so ${openListings.map((l) => l.playerName).join(", ")} ${openListings.length === 1 ? "has" : "have"} been taken off the loan list. List ${openListings.length === 1 ? "him" : "them"} again next season if you still want to.`,
      ),
    );
  const closing = new Set([...openListings, ...legacyOnLoan]);
  return {
    ...state,
    teams: state.teams.map((t) => {
      if (t.id === me.id) {
        const players = t.players.map((p) => {
          if (homeIds.has(p.id)) {
            const { loanOut, ...rest } = p;
            return rest;
          }
          if (legacyIds.has(p.id)) {
            const { loanedOut: _lo, loanedTo, ...rest } = p;
            return rest;
          }
          return p;
        });
        const have = new Set(players.map((p) => p.id));
        return { ...t, players: [...players, ...back.filter((b) => !have.has(b.id))] };
      }
      return t.players?.some((p) => dueIds.has(p.id)) ? { ...t, players: t.players.filter((p) => !dueIds.has(p.id)) } : t;
    }),
    loanedPlayers: closing.size
      ? (state.loanedPlayers || []).map((l) => (closing.has(l) ? { ...l, active: false, onLoan: false, status: l.onLoan ? "returned" : "season_end" } : l))
      : state.loanedPlayers,
    transferHistory: history.length ? [...(state.transferHistory || []), ...history] : state.transferHistory,
    mailbox: mails.length ? [...mails, ...(state.mailbox || [])].slice(0, 200) : state.mailbox,
  };
}
