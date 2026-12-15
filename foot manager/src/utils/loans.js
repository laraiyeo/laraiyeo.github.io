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
 */
import { getSeasonLength } from "./weekFlow";

export const loanActions = { LOAN_IN_PLAYER: "LOAN_IN_PLAYER" };
export const isLoanAction = (type) => type === loanActions.LOAN_IN_PLAYER;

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
        { playerId: player.id },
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
        { playerId: p.id },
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
