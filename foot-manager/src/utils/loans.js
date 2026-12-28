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
 * Loans out (second half of this file): the manager lists a player on his
 * own terms (LOAN_TERMS: the role he'd have there — starter, sub, or a
 * reserve at a bigger club — where: his league, his country, abroad or one
 * country / league; the length; a minimum fee and wage share; and how many
 * weeks he stays on the market). Every week on the market brings new offers
 * by mail from clubs that fit those terms — in his league, the other
 * divisions and leagues abroad (the world's simulated clubs), from different
 * leagues where possible — and they stay on the table until the listing
 * closes, so the manager picks the one he likes. Stricter terms: fewer clubs,
 * and some won't meet the fee or wage share. The listing comes off the market
 * after its last week with no offer accepted. An accepted offer moves the player to the
 * borrowing club with a `loanOut` record: a league club's squad (he plays for
 * them), or — a club of another league — `state.loansAbroad`, where his
 * weeks there are simulated (minutes by how he compares with the club, goals,
 * assists, ratings) and he still ages at the New Year. He comes back when the
 * loan ends (half-season loans after their last week, season loans at the
 * season end, before the rollover).
 *
 * Career timeline: `careerMoves` lists a player's moves (the career's own
 * transfer history plus the world market's deals), marking loan starts and
 * loan ends.
 */
import { getSeasonLength } from "./weekFlow";
import { BADGE_TIERS, BADGE_DEFINITIONS, normalizeBadgeLevel } from "./badgeSystem";
import { teamById } from "./teamLookup";
import { seeded } from "./sim";
import { hashStr } from "./fictional";
import { agePlayerOneYear } from "./aging";
import { playerValue } from "./customSquad";
import { abroadFixture, fitLoanWeek, recordLoanGame } from "./loanGameLog";
import { lastName } from "./playerName";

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
  if (action.type === loanActions.LIST_FOR_LOAN) return listForLoan(state, action.payload?.playerId, action.payload?.terms);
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
      loanReturn: true, // the loan's end (careerMoves: "Loan End")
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

/** Every player of the manager's club currently out on loan, with his borrowing club (abroad: `team.abroad`). */
export function loanedOut(state) {
  const out = [];
  for (const t of state?.teams || []) {
    if (t.id === state.playerTeam) continue;
    for (const p of t.players || []) if (p.loanOut && String(p.loanOut.parentId) === String(state.playerTeam)) out.push({ player: p, team: t });
  }
  for (const e of state?.loansAbroad || []) if (e?.player?.loanOut && String(e.player.loanOut.parentId) === String(state.playerTeam)) out.push({ player: e.player, team: e.club });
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
export function loanSuitors(state, player, { minFit = -2 } = {}) {
  if (!player) return [];
  const pos = player.position || "MID";
  const need = STARTERS[pos] || 3;
  const home = homeLeague(state);
  const out = [];
  for (const t of state?.teams || []) {
    if (t.id === state.playerTeam || t.guest || !(t.players || []).length) continue;
    if ((t.players || []).length >= 32) continue;
    const at = t.players.filter((p) => (p.position || "MID") === pos).map((p) => p.overall || 50).sort((a, b) => b - a);
    const bar = at.length >= need ? at[need - 1] : 0; // the worst current starter
    const gap = (player.overall || 50) - bar;
    // Young players with growth in them are worth a punt a few points below the bar
    const youth = (player.age || 25) <= 21 ? 3 : 0;
    if (gap + youth >= minFit) out.push({ team: t, fit: gap + youth, league: home, rating: clubRating(t) });
  }
  return out.sort((a, b) => b.fit - a.fit);
}

/** A league club's level, like the world's club ratings: its best 14 players' average OVR. */
export function clubRating(t) {
  const top = (t?.players || []).map((p) => p.overall || 50).sort((a, b) => b - a).slice(0, 14);
  return top.length ? top.reduce((n, v) => n + v, 0) / top.length : 60;
}

/** The manager's league as an offer's league line. */
export function homeLeague(state) {
  const key = state?.world?.userLeague || state?.leagueData?.leagueId || "home";
  const meta = state?.world?.meta?.[key] || {};
  return { key: String(key), name: state?.leagueData?.leagueName || meta.name || "League", country: meta.country || state?.leagueData?.country || "", flag: meta.flag || "" };
}

/**
 * Clubs of the other leagues (the world's simulated divisions, at home and
 * abroad) that would give this player minutes: their level (rating) is about
 * his or a little below; a young player is worth a punt a little above it.
 * @returns [{ team, fit, abroad: true, league: { key, name, country, flag }, rating }]
 */
export function worldLoanSuitors(state, player, { minFit = -2, maxFit = 9 } = {}) {
  const world = state?.world;
  if (!player || !world?.leagues || !world?.teams) return [];
  const ovr = player.overall || 50;
  const youth = (player.age || 25) <= 21 ? 3 : 0;
  const inLeague = new Set((state.teams || []).filter((t) => !t.guest).map((t) => String(t.id)));
  const out = [];
  for (const [key, lg] of Object.entries(world.leagues)) {
    if (key === world.userLeague) continue;
    const meta = world.meta?.[key] || {};
    for (const id of lg.teams || []) {
      const w = world.teams[String(id)];
      if (!w || inLeague.has(String(id))) continue;
      const fit = ovr - (w.rating || 60) + youth;
      if (fit < minFit || fit > maxFit) continue;
      out.push({
        team: { id: String(id), name: w.name, shortName: w.short, teamColor: w.color || "", teamLogoUrl: w.logo || "" },
        fit,
        abroad: true,
        league: { key, name: meta.name || key, country: meta.country || "", flag: meta.flag || "" },
        rating: w.rating || 60,
      });
    }
  }
  return out.sort((a, b) => b.fit - a.fit);
}

/** Every club that would take him on loan: the league's (loanSuitors) and the world's. */
export function allLoanSuitors(state, player, opts) {
  return [...loanSuitors(state, player, opts), ...worldLoanSuitors(state, player, opts)];
}

/** At most this many new offers arrive for one player in a week. */
export const MAX_LOAN_OFFERS = 3;
/** …and at most this many wait on the table at once. */
export const MAX_PENDING_LOAN_OFFERS = 9;

/**
 * `n` suitors for this round of offers: clubs that suit him best (a few points
 * below or at his level), from as many different leagues as possible.
 */
export function pickLoanSuitors(suitors, n, rng = Math.random) {
  if (!(n > 0) || !suitors.length) return [];
  // Best fit: he'd start but not walk it (a fit of about 3); a little luck on top
  const scored = suitors.map((x) => ({ x, sc: -Math.abs((x.fit || 0) - 3) + rng() * 3 })).sort((a, b) => b.sc - a.sc);
  const pool = scored.slice(0, 18).map((y) => y.x);
  const picked = [];
  const leagues = new Set();
  const countries = new Set();
  // New league and country first, then a new league, then anyone
  for (const pass of [0, 1, 2]) {
    for (const x of pool) {
      if (picked.length >= n) break;
      if (picked.includes(x)) continue;
      const lk = x.league?.key || "?";
      const ck = x.league?.country || lk;
      if (pass === 0 && (leagues.has(lk) || countries.has(ck))) continue;
      if (pass === 1 && leagues.has(lk)) continue;
      picked.push(x);
      leagues.add(lk);
      countries.add(ck);
    }
  }
  return picked;
}

/** How much he'd play there, from how he compares with the club (fit). */
export const loanPlayShare = (fit) => clamp(0.6 + (fit || 0) * 0.05, 0.12, 0.92);
export const loanRoleText = (share) => (share >= 0.72 ? "Regular starter" : share >= 0.5 ? "In the rotation" : "Back-up");

// ── The manager's terms for a loan out ─────────────────────────────────────
// Role bands by fit (loanPlayShare: 0.6 + fit × 0.05): a starter plays 72%+
// of the games, a sub 50–72%, a reserve (a back-up at a bigger club) less.
export const LOAN_ROLE_TERMS = [
  { id: "any", label: "Any", hint: "Starter or sub, wherever he'd play" },
  { id: "starter", label: "Starter", hint: "Only clubs he'd start for", minFit: 2.4 },
  { id: "sub", label: "Sub", hint: "In the rotation", minFit: -2, maxFit: 2.4 },
  { id: "reserve", label: "Reserve", hint: "A back-up at a bigger club", minFit: -8, maxFit: -2 },
];
export const LOAN_LENGTH_TERMS = [
  { id: "any", label: "Any" },
  { id: "half", label: "Half season" },
  { id: "season", label: "Full season" },
];
// Minimum fee, as a share of what a full loan of him is worth (loanFeeGuide)
export const LOAN_FEE_TERMS = [
  { id: "any", label: "Any", ratio: 0 },
  { id: "fair", label: "Fair", ratio: 0.6 },
  { id: "high", label: "High", ratio: 0.9 },
];
export const LOAN_WAGE_TERMS = [
  { id: 0, label: "Any" },
  { id: 0.5, label: "50%+" },
  { id: 0.75, label: "75%+" },
  { id: 1, label: "All" },
];
export const DEFAULT_LOAN_TERMS = { role: "any", where: { scope: "any" }, length: "any", fee: "any", wage: 0, weeks: null };
/** Weeks a listing can stay on the market now (he has to go before the season's last couple of weeks). */
export const loanMarketMaxWeeks = (state) => clamp(getSeasonLength(state) - (state?.currentWeek || 1) - 1, 1, 8);

/** Terms with every field filled in and in range (old listings: none → the defaults). */
export function normalizeLoanTerms(terms, state, fallbackWeeks) {
  const t = { ...DEFAULT_LOAN_TERMS, ...(terms || {}) };
  const where = t.where && typeof t.where === "object" ? t.where : { scope: "any" };
  const weeks = clamp(Math.round(t.weeks || fallbackWeeks || 3), 1, loanMarketMaxWeeks(state));
  return {
    role: LOAN_ROLE_TERMS.some((r) => r.id === t.role) ? t.role : "any",
    where: { scope: ["any", "league", "country", "abroad", "pick"].includes(where.scope) ? where.scope : "any", country: where.country || null, leagueKey: where.leagueKey || null },
    length: LOAN_LENGTH_TERMS.some((r) => r.id === t.length) ? t.length : "any",
    fee: LOAN_FEE_TERMS.some((r) => r.id === t.fee) ? t.fee : "any",
    wage: LOAN_WAGE_TERMS.some((r) => r.id === t.wage) ? t.wage : 0,
    weeks,
  };
}

/**
 * What a full-season loan of him is worth to a club: a share of the larger of
 * his transfer value and what his profile says he's worth (OVR, age, position,
 * potential — customSquad.playerValue: a young player's database value can lag
 * well behind his rating and promise), more for a young player with growing
 * left to do (clubs pay to develop him), and scaled by the borrowing club's
 * level (`rating`, its best players' average OVR): a big club pays more than
 * a small one. Without a club: a club of about his level.
 */
export const LOAN_OUT_SHARE = 0.22;
export function loanWorth(player, rating) {
  if (!player) return 0;
  const ovr = player.overall || 50;
  const age = player.age || 25;
  const pot = Math.max(ovr, player.potential || ovr);
  let profile = 0;
  try {
    profile = playerValue({ overall: ovr, age, position: player.position || "MID", potential: pot });
  } catch (e) {
    profile = 0;
  }
  const base = Math.max(player.value || 0, profile);
  const growth = age <= 23 ? 1 + Math.min(0.6, Math.max(0, pot - ovr) * 0.03) : 1;
  const level = clamp(1 + ((rating ?? ovr) - ovr) * 0.04 + ((rating ?? ovr) - 65) * 0.02, 0.55, 1.5);
  return Math.round((base * LOAN_OUT_SHARE * growth * level) / 1000) * 1000;
}
/** A full season's loan of him, for a club of about his level (the "Fair" / "High" fees are shares of it). */
export const loanFeeGuide = (player) => loanWorth(player);

/** The countries and leagues clubs could take him from (for the "where" picker): [{ country, flag, leagues: [{ key, name }] }]. */
export function loanDestinations(state, player) {
  const by = new Map();
  for (const x of allLoanSuitors(state, player, { minFit: -8 })) {
    const c = x.league?.country || "";
    if (!by.has(c)) by.set(c, { country: c, flag: x.league?.flag || "", leagues: new Map(), clubs: 0 });
    const e = by.get(c);
    e.clubs++;
    if (x.league?.key && !e.leagues.has(x.league.key)) e.leagues.set(x.league.key, { key: x.league.key, name: x.league.name });
  }
  return [...by.values()].filter((e) => e.country).map((e) => ({ ...e, leagues: [...e.leagues.values()] })).sort((a, b) => b.clubs - a.clubs);
}

/** Clubs that fit these terms' role and "where" (fee, wage share and length are decided club by club). */
export function termsSuitors(state, player, terms) {
  const t = normalizeLoanTerms(terms, state);
  const band = LOAN_ROLE_TERMS.find((r) => r.id === t.role) || LOAN_ROLE_TERMS[0];
  const minFit = band.minFit ?? -2;
  const maxFit = band.maxFit ?? Infinity;
  const home = homeLeague(state).country;
  const w = t.where;
  return allLoanSuitors(state, player, { minFit, maxFit: Math.min(9, maxFit) }).filter((x) => {
    if (x.fit < minFit || x.fit >= maxFit) return false;
    if (w.scope === "league") return !x.abroad;
    if (w.scope === "country") return !home || (x.league?.country || home) === home;
    if (w.scope === "abroad") return !!home && !!x.abroad && x.league?.country && x.league.country !== home;
    if (w.scope === "pick") return w.leagueKey ? x.league?.key === w.leagueKey : !w.country || x.league?.country === w.country;
    return true;
  });
}

/** For the listing screen: how many clubs fit, and how likely offers are. */
export function loanTermsOutlook(state, player, terms) {
  const t = normalizeLoanTerms(terms, state);
  const clubs = termsSuitors(state, player, t).length;
  const strict = (LOAN_FEE_TERMS.find((f) => f.id === t.fee)?.ratio || 0) + (t.wage >= 1 ? 0.35 : t.wage >= 0.75 ? 0.2 : t.wage >= 0.5 ? 0.05 : 0);
  const odds = !clubs ? "none" : clubs >= 8 && strict < 0.7 ? "good" : clubs >= 3 && strict < 1 ? "fair" : "slim";
  return { clubs, odds, terms: t };
}

/** "Starter · Germany · full season · fee $2M+ · 75%+ of wages · 4 weeks" */
export function loanTermsText(terms, player) {
  const t = { ...DEFAULT_LOAN_TERMS, ...(terms || {}) };
  const w = t.where || {};
  const where = w.scope === "league" ? "your league" : w.scope === "country" ? "your country" : w.scope === "abroad" ? "abroad" : w.scope === "pick" ? w.leagueName || w.country || "anywhere" : "anywhere";
  const fee = LOAN_FEE_TERMS.find((f) => f.id === t.fee);
  return [
    t.role === "any" ? "any role" : (LOAN_ROLE_TERMS.find((r) => r.id === t.role)?.label || "").toLowerCase(),
    where,
    t.length === "any" ? "any length" : t.length === "half" ? "half season" : "full season",
    fee?.ratio ? `fee ${money(Math.round((loanFeeGuide(player) * fee.ratio) / 1000) * 1000)}+` : null,
    t.wage ? `${t.wage >= 1 ? "all" : `${Math.round(t.wage * 100)}%+`} of wages` : null,
    t.weeks ? `${t.weeks} week${t.weeks === 1 ? "" : "s"} on the market` : null,
  ].filter(Boolean).join(" · ");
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
  const suitors = allLoanSuitors(state, player).length;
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

function listForLoan(state, playerId, rawTerms) {
  const p = playerMine(state, playerId);
  const check = canListForLoan(state, p);
  if (!check.ok) return state;
  const now = absOf(state);
  const terms = normalizeLoanTerms(rawTerms, state, check.windowWeeks);
  const listing = {
    playerId: p.id,
    playerName: p.name,
    position: p.position,
    overall: p.overall,
    listedSeason: state.currentSeason,
    listedWeek: state.currentWeek,
    listedAbs: now,
    windowWeeks: terms.weeks,
    // On the market for `weeks` weeks: offers come in every one of them, and
    // stay on the table until it closes (after its last week)
    expiresAbs: now + terms.weeks,
    nextOfferAbs: now + 1,
    terms,
    passed: [],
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

/**
 * Terms a club offers for a listed player (`x`: a suitor — team, fit, league,
 * abroad), meeting the manager's terms — or null when this club won't (the
 * fee or the wage share is more than it will pay, or it wants a half-season
 * loan too late in the season).
 */
function makeOffer(state, player, x, rawTerms) {
  const { team, fit } = x;
  const terms = normalizeLoanTerms(rawTerms, state);
  const len = getSeasonLength(state);
  const weeksLeft = Math.max(1, len - (state.currentWeek || 1) + 1);
  if (terms.length === "half" && weeksLeft < 6) return null;
  const half = terms.length === "half" ? true : terms.length === "season" ? false : weeksLeft >= 10 && Math.random() < 0.4;
  const endWeek = half ? Math.min(len - 1, (state.currentWeek || 1) + Math.ceil(weeksLeft / 2)) : null;
  const weeks = half ? endWeek - (state.currentWeek || 1) + 1 : weeksLeft;
  const frac = clamp(weeks / len, 0.2, 1);
  // How much they want him: most bid close to what he's worth (a club he'd walk into, a bit more)
  const keen = clamp(0.78 + fit * 0.015 + Math.random() * 0.22, 0.7, 1.1);
  const worth = loanWorth(player, x.rating) * frac;
  let fee = Math.round((worth * keen) / 1000) * 1000;
  const want = LOAN_FEE_TERMS.find((f) => f.id === terms.fee)?.ratio || 0;
  if (want) {
    // Keen clubs stretch to the asking fee (the guide's share: a smaller club stretches further); the rest pass
    const asked = Math.round((loanFeeGuide(player) * want * frac) / 1000) * 1000;
    if (fee < asked && keen + Math.random() * 0.25 < want + 0.15) return null;
    fee = Math.max(fee, asked);
  }
  let wageShare = [0.5, 0.75, 1, 1][Math.floor(Math.random() * 4)];
  if (terms.wage && wageShare < terms.wage) {
    // Asked to cover more of his wages: some will, some won't
    if (keen + Math.random() * 0.35 < terms.wage * 0.85) return null;
    wageShare = terms.wage;
  }
  return {
    id: `lo_${player.id}_${team.id}_${absOf(state)}_${Math.random().toString(36).slice(2, 6)}`,
    teamId: team.id,
    teamName: team.name,
    teamColor: team.teamColor || "",
    teamLogoUrl: team.teamLogoUrl || "",
    // Where the club plays, and what he'd be there (compare offers)
    abroad: !!x.abroad,
    leagueKey: x.league?.key || null,
    leagueName: x.league?.name || "",
    country: x.league?.country || "",
    flag: x.league?.flag || "",
    role: loanRoleText(loanPlayShare(fit)),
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
    // Its last week on the market is the week of expiresAbs: it closes after that
    if (now > l.expiresAbs) {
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
    // Every week on the market: new offers from clubs that fit the manager's
    // terms (termsSuitors), in the league and the world's other leagues, one to
    // three a week from different leagues where possible. A club that turned
    // the terms down doesn't ask again; offers wait until the listing closes.
    const asked = new Set([...(l.offers || []).map((o) => String(o.teamId)), ...(l.passed || []).map(String)]);
    const suitors = termsSuitors(state, p, l.terms).filter((x) => !asked.has(String(x.team.id)));
    const room = Math.max(0, MAX_PENDING_LOAN_OFFERS - pending.length);
    const roll = Math.random();
    const want = Math.min(room, MAX_LOAN_OFFERS, roll < 0.2 ? 3 : roll < 0.6 ? 2 : 1);
    changed = true;
    const tried = pickLoanSuitors(suitors, Math.min(suitors.length, want * 3));
    const fresh = [];
    const passed = [];
    for (const x of tried) {
      if (fresh.length >= want) break;
      const o = makeOffer(state, p, x, l.terms);
      if (o) fresh.push(o);
      else passed.push(String(x.team.id));
    }
    if (fresh.length) {
      mails.push(
        mailItem(
          state,
          `mail_loan_offer_${p.id}`,
          fresh.length > 1 ? `${fresh.length} loan offers for ${p.name}` : `Loan offer for ${p.name}`,
          fresh
            .map((o) => `${o.teamName}${o.leagueName ? ` (${o.leagueName}${o.country ? `, ${o.country}` : ""})` : ""} want ${p.name} on loan ${lengthText(o)}: ${money(o.fee)} fee, paying ${Math.round(o.wageShare * 100)}% of his wages. ${o.role || ""}`.trim())
            .join("\n") +
            `\n\nAccept one below or in Team Management; offers stay open until the listing closes${l.expiresAbs - now > 0 ? ` in ${l.expiresAbs - now} week${l.expiresAbs - now === 1 ? "" : "s"}` : " after this week"}${pending.length ? ` (${pending.length + fresh.length} on the table now)` : ""}.`,
          { playerId: p.id, data: { kind: "loanOffer", playerId: p.id, player: playerSnapLite(p), offerIds: fresh.map((o) => o.id), offers: fresh.map(offerSnap) } },
        ),
      );
    }
    return { ...l, offers: [...(l.offers || []), ...fresh], passed: [...(l.passed || []), ...passed], nextOfferAbs: now + 1 };
  });

  let s = changed ? { ...state, loanedPlayers } : state;
  // Players at clubs abroad: their week there, and the New Year if it has passed
  s = abroadWeek(s);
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

const offerSnap = (o) => ({ id: o.id, teamId: o.teamId, teamName: o.teamName, teamColor: o.teamColor, teamLogoUrl: o.teamLogoUrl, length: o.length, endWeek: o.endWeek, fee: o.fee, wageShare: o.wageShare, status: o.status, abroad: !!o.abroad, leagueName: o.leagueName || "", country: o.country || "", flag: o.flag || "", role: o.role || "" });

/** "Bundesliga · Germany · Regular starter" — where an offer's club plays and what he'd be there. */
export const loanOfferWhere = (o) => [o?.flag ? `${o.flag} ${o.leagueName || ""}`.trim() : o?.leagueName, o?.country, o?.role].filter(Boolean).join(" · ");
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
  // A league club (he joins its squad), or a club of another league (he goes to state.loansAbroad)
  const leagueClub = offer.abroad ? null : state.teams.find((t) => !t.guest && String(t.id) === String(offer.teamId));
  const borrower = leagueClub || abroadClub(state, offer);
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
      ...(leagueClub ? {} : { abroad: true, agedYear: state.lastAgedYear ?? null }),
    },
    teamHistory: [...closeHistory(p.teamHistory, state), historyEntry(borrower, state, { loan: true })],
  };
  const until = endWeek ? `week ${endWeek}` : "the end of the season";
  return {
    ...state,
    teams: state.teams.map((t) => {
      if (t.id === me.id) return { ...t, players: t.players.filter((x) => x.id !== p.id), budget: (t.budget || 0) + offer.fee };
      if (leagueClub && t.id === leagueClub.id) return { ...t, players: [...t.players, loanee], budget: (t.budget || 0) - offer.fee };
      return t;
    }),
    ...(leagueClub ? {} : { loansAbroad: [...(state.loansAbroad || []).filter((e) => String(e?.player?.id) !== String(p.id)), { player: loanee, club: borrower }] }),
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
      { type: "OUT", loan: true, playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: offer.fee, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), fromTeam: me.name, fromTeamId: me.id, toTeam: borrower.name, toTeamId: borrower.id, toTeamColor: borrower.teamColor || "", toTeamLogoUrl: borrower.teamLogoUrl || "" },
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
  const first = lastName(name) || "He";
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
  // Abroad: his last week there and any New Year first, so they count when he comes home
  state = abroadWeek(state);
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
    history.push({ type: "IN", loan: true, loanReturn: true, playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: 0, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), fromTeam: team.name, fromTeamId: team.id, fromTeamColor: team.teamColor || "", fromTeamLogoUrl: team.teamLogoUrl || "", toTeam: me.name, toTeamId: me.id });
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
  const result = {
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
    ...((state.loansAbroad || []).some((e) => dueIds.has(e?.player?.id)) ? { loansAbroad: state.loansAbroad.filter((e) => !dueIds.has(e?.player?.id)) } : {}),
    loanedPlayers: closing.size
      ? (state.loanedPlayers || []).map((l) => (closing.has(l) ? { ...l, active: false, onLoan: false, status: l.onLoan ? "returned" : "season_end" } : l))
      : state.loanedPlayers,
    transferHistory: history.length ? [...(state.transferHistory || []), ...history] : state.transferHistory,
    mailbox: mails.length ? [...mails, ...(state.mailbox || [])].slice(0, 200) : state.mailbox,
  };
  // The club he was at may ask to keep him for good: one offer (sales.js)
  if (!due.length) return result;
  try {
    return require("./sales").loanClubApproaches(result, due.map(({ player, team }) => ({ player: back.find((b) => b.id === player.id) || player, team })));
  } catch (e) {
    console.warn("Loan club approaches failed:", e);
    return result;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Loans to clubs of other leagues (state.loansAbroad: [{ player, club }])
// ─────────────────────────────────────────────────────────────────────────────

/** A world club as a borrowing club (an offer from another league). */
function abroadClub(state, offer) {
  const w = state?.world?.teams?.[String(offer?.teamId)];
  if (!w) return null;
  return {
    id: String(offer.teamId),
    name: w.name,
    shortName: w.short,
    teamColor: w.color || "",
    teamLogoUrl: w.logo || "",
    abroad: true,
    leagueKey: offer.leagueKey || null,
    leagueName: offer.leagueName || "",
    country: offer.country || "",
    flag: offer.flag || "",
    rating: w.rating || 60,
  };
}

/**
 * Players abroad get a year older with everyone else: catch up any New Year
 * (state.lastAgedYear) since the loan started, with the share of minutes he
 * has played there.
 */
export function ageAbroad(state) {
  const list = state?.loansAbroad;
  const year = state?.lastAgedYear;
  if (!list?.length || year == null || !Number.isFinite(Number(year))) return state;
  let changed = false;
  const next = list.map((e) => {
    const lo = e?.player?.loanOut;
    if (!lo) return e;
    if (lo.agedYear == null) {
      changed = true;
      return { ...e, player: { ...e.player, loanOut: { ...lo, agedYear: Number(year) } } };
    }
    if (lo.agedYear >= year) return e;
    const mins = e.player.statistics?.[state.currentSeason]?.minutesPlayed || 0;
    const share = lo.weeksAbroad > 0 ? clamp(mins / (lo.weeksAbroad * 90), 0, 1) : null;
    let p = e.player;
    for (let y = lo.agedYear + 1; y <= year; y++) p = agePlayerOneYear(p, { year: y, playShare: share });
    changed = true;
    return { ...e, player: { ...p, loanOut: { ...lo, agedYear: Number(year) } } };
  });
  return changed ? { ...state, loansAbroad: next } : state;
}

const GOALS_PER_APP = { FWD: 0.019, MID: 0.008, DEF: 0.0025 };
const ASSISTS_PER_APP = { FWD: 0.008, MID: 0.011, DEF: 0.004 };

/**
 * One week of a player at a club abroad: does he play (by how he compares
 * with the club — loanPlayShare), for how long, goals, assists, a rating, and
 * for a keeper clean sheets / goals conceded. Written into his season
 * statistics and a league line for that club in compStats (careerStats.js).
 * Seeded by season, week and player, so a reload never changes it.
 */
export function abroadMatchWeek(p, club, { season, week }) {
  const ovr = p.overall || 60;
  const rating = club?.rating || 60;
  const share = loanPlayShare(ovr - rating + ((p.age || 25) <= 21 ? 3 : 0));
  const r = seeded(hashStr(`${season}|${week}|${p.id}|abroad`));
  const roll = r();
  const start = roll < share;
  const sub = !start && roll < share + (1 - share) * 0.35;
  if (!start && !sub) return null;
  const mins = start ? 75 + Math.floor(r() * 16) : 10 + Math.floor(r() * 25);
  const pos = p.position || "MID";
  const edge = Math.max(0, ovr - 58);
  const scale = mins / 80;
  const goals = r() < edge * (GOALS_PER_APP[pos] || 0) * scale ? (r() < 0.12 ? 2 : 1) : 0;
  const assists = r() < edge * (ASSISTS_PER_APP[pos] || 0) * scale ? 1 : 0;
  let gc = 0;
  if (pos === "GK") {
    const gaRate = clamp(1.35 - (rating - 65) * 0.04, 0.5, 2.4);
    gc = r() < Math.exp(-gaRate) ? 0 : 1 + (r() < 0.4 ? 1 : 0) + (r() < 0.15 ? 1 : 0);
  }
  const mr = clamp(6.3 + (ovr - rating) * 0.04 + goals * 0.6 + assists * 0.35 + (pos === "GK" && !gc ? 0.4 : -gc * 0.2) + (r() - 0.5), 5, 9.5);
  return { start, mins, goals, assists, rating: Math.round(mr * 10) / 10, gc: pos === "GK" ? gc : null, cs: pos === "GK" && start && gc === 0 };
}

/** Fold one abroad week into a player's statistics and compStats. */
function addAbroadWeek(p, club, season, w) {
  const st = { ...(p.statistics?.[season] || {}) };
  st.appearances = (st.appearances || 0) + 1;
  st.minutesPlayed = (st.minutesPlayed || 0) + w.mins;
  st.goals = (st.goals || 0) + w.goals;
  st.assists = (st.assists || 0) + w.assists;
  st.matchRating = (st.matchRating || 0) + w.rating;
  st.matchRatingCount = (st.matchRatingCount || 0) + 1;
  if (w.mins >= 90) st.fullMatches = (st.fullMatches || 0) + 1;
  if (w.gc != null) {
    st.goalsAgainst = (st.goalsAgainst || 0) + w.gc;
    if (w.cs) st.cleanSheets = (st.cleanSheets || 0) + 1;
  }
  const lines = [...(p.compStats?.[season] || [])];
  const i = lines.findIndex((l) => String(l.t) === String(club.id) && l.k === "L" && !l.est);
  const line = i >= 0 ? { ...lines[i] } : { t: String(club.id), k: "L", n: club.leagueName || "League", ...(club.leagueKey ? { lk: club.leagueKey } : {}) };
  const add = (f, v) => {
    if (v) line[f] = (line[f] || 0) + v;
  };
  add("ap", 1);
  add("g", w.goals);
  add("a", w.assists);
  add("mp", w.mins);
  add("rs", Math.round(w.rating * 10));
  add("rc", 1);
  if (w.gc != null) {
    add("gc", w.gc);
    add("cs", w.cs ? 1 : 0);
  }
  if (i >= 0) lines[i] = line;
  else lines.push(line);
  return { ...p, statistics: { ...(p.statistics || {}), [season]: st }, compStats: { ...(p.compStats || {}), [season]: lines } };
}

/**
 * Weekly tick for players abroad (ADVANCE_WEEK, also run before loans end so
 * their last week counts): the week just played (currentWeek − 1) once per
 * player, while the loan runs; then the New Year catch-up (ageAbroad).
 */
export function abroadWeek(state) {
  const list = state?.loansAbroad;
  if (!list?.length) return state;
  const season = state.currentSeason || 1;
  const played = (state.currentWeek || 1) - 1;
  const len = getSeasonLength(state);
  const stamp = `${season}|${played}`;
  let changed = false;
  const next = list.map((e) => {
    const lo = e?.player?.loanOut;
    if (!lo || lo.lastWeek === stamp) return e;
    changed = true;
    const inLoan = played >= 1 && played <= len && !(lo.startSeason === season && played < (lo.startWeek || 1)) && !(lo.endWeek != null && lo.endSeason === season && played > lo.endWeek);
    let p = e.player;
    if (inLoan) {
      // (fitted to the loan club's fixture that week; logged for his game log: loanGameLog.js)
      const fx = abroadFixture(state, e.club, season, played);
      const w = fitLoanWeek(abroadMatchWeek(p, e.club, { season, week: played }), fx);
      if (w) p = recordLoanGame(addAbroadWeek(p, e.club, season, w), e.club, w, fx, { season, week: played });
    }
    return { ...e, player: { ...p, loanOut: { ...lo, lastWeek: stamp, weeksAbroad: (lo.weeksAbroad || 0) + (inLoan ? 1 : 0) } } };
  });
  return ageAbroad(changed ? { ...state, loansAbroad: next } : state);
}

/** A player loaned abroad (for his profile), or null. */
export function abroadLoanee(state, playerId) {
  const e = (state?.loansAbroad || []).find((x) => String(x?.player?.id) === String(playerId));
  return e ? { player: e.player, team: e.club } : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Career timeline
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A player's moves for his Career tab, most recent first: the career's own
 * transfer history plus the world market's deals (world.moves; a loan there
 * ends with its season). Each carries `kind`: "loanStart", "loanEnd" or null
 * (a transfer). Old saves recorded a loan's end without `loanReturn`: a loan
 * move straight back to the club the open loan came from is its end.
 */
export function careerMoves(state, player) {
  if (!player) return [];
  const pid = String(player.id);
  const own = (state?.transferHistory || []).filter((t) => (t.playerId != null ? String(t.playerId) === pid : t.playerName === player.name));
  const extra = [];
  const len = getSeasonLength(state);
  const club = (id) => {
    const t = teamById(state, id);
    return { name: t?.displayName || t?.name || "Club abroad", color: t?.teamColor || "", logo: t?.teamLogoUrl || "" };
  };
  for (const m of state?.world?.moves || []) {
    if (String(m.id) !== pid) continue;
    const a = club(m.from);
    const b = club(m.to);
    const base = { playerId: pid, playerName: player.name, type: "AI", world: true };
    extra.push({ ...base, loan: !!m.loan, amount: m.fee || 0, season: m.s, week: m.w, fromTeam: a.name, fromTeamId: m.from, fromTeamColor: a.color, fromTeamLogoUrl: a.logo, toTeam: b.name, toTeamId: m.to, toTeamColor: b.color, toTeamLogoUrl: b.logo });
    if (m.loan && m.until != null && (state.currentSeason || 1) > m.until)
      extra.push({ ...base, loan: true, loanReturn: true, amount: 0, season: m.until, week: len, fromTeam: b.name, fromTeamId: m.to, fromTeamColor: b.color, fromTeamLogoUrl: b.logo, toTeam: a.name, toTeamId: m.from, toTeamColor: a.color, toTeamLogoUrl: a.logo });
  }
  const dup = (x) => own.some((o) => o.season === x.season && o.week === x.week && String(o.toTeamId) === String(x.toTeamId));
  const ordered = [...own, ...extra.filter((x) => !dup(x))]
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (a.t.season || 0) - (b.t.season || 0) || (a.t.week || 0) - (b.t.week || 0) || a.i - b.i)
    .map((x) => x.t);
  // Loans still running at each point (a loan back to where one came from ends it)
  let open = [];
  const out = ordered.map((t) => {
    if (!t.loan) return { ...t, kind: null };
    let i = -1;
    for (let j = open.length - 1; j >= 0 && i < 0; j--) if (String(t.fromTeamId) === String(open[j].toTeamId) && String(t.toTeamId) === String(open[j].fromTeamId)) i = j;
    if (t.loanReturn || i >= 0) {
      if (i >= 0) open = open.filter((_, j) => j !== i);
      return { ...t, kind: "loanEnd" };
    }
    open = [...open, t];
    return { ...t, kind: "loanStart" };
  });
  return out.reverse();
}
