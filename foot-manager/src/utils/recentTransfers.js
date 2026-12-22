/**
 * recentTransfers.js — the rows of the Transfer Market's "Recent" view.
 *
 * `state.transferHistory` entries only carry the move itself (who, from, to,
 * fee, when). The contract side (wage, years left, loan terms) lives on the
 * player, so each row is joined with the player's current record in the
 * league squads. Pure: no React, tested in _tests/recent_transfers.js.
 *
 * "World": the other leagues' deals (state.world.moves, worldMarket.js) of
 * this season and the last, with the league clubs' signings from abroad.
 */
import { worldPool } from "./worldSim";
import { ageDbRow } from "./worldPlayers";
import { fakePlayerName } from "./fictional";

export const RECENT_FILTERS = [
  { key: "all", label: "All" },
  { key: "in", label: "Signed" },
  { key: "out", label: "Sold" },
  { key: "loan", label: "Loans" },
  { key: "league", label: "League" },
  { key: "world", label: "World" },
];

// dir: natural direction (newest first, biggest fee first); tap again to reverse
export const RECENT_SORTS = [
  { key: "date", label: "Date", dir: "desc" },
  { key: "fee", label: "Fee", dir: "desc" },
];

const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Club branding for a crest: the live league team, else the world table, else what the entry kept. */
export function clubInfo(state, id, name, color, logo) {
  const live = id != null ? (state.teams || []).find((t) => String(t.id) === String(id)) : null;
  const wt = id != null ? state.world?.teams?.[id] : null;
  return {
    id: id ?? null,
    name: live?.name || name || wt?.name || "Unknown",
    color: live?.teamColor || wt?.color || color || "",
    logoUrl: live?.teamLogoUrl || wt?.logo || logo || "",
  };
}

/** The player's current record and club, searched by id across the league squads. */
export function findLivePlayer(state, playerId) {
  if (playerId == null) return null;
  for (const t of state.teams || []) {
    const p = (t.players || []).find((x) => String(x.id) === String(playerId));
    if (p) return { player: p, team: t };
  }
  return null;
}

/** "End of S4" for a contract with `years` seasons left (the current one included). */
export function contractExpiry(years, currentSeason) {
  const y = Math.max(1, Math.round(years ?? 1));
  return `End of S${(currentSeason || 1) + y - 1}`;
}

/** The kind of move, from the user's side: in | out | league (two other clubs). */
export function moveKind(entry, playerTeam) {
  if (entry?.type === "IN") return "in";
  if (entry?.type === "OUT") return "out";
  if (playerTeam != null && String(entry?.toTeamId) === String(playerTeam)) return "in";
  if (playerTeam != null && String(entry?.fromTeamId) === String(playerTeam)) return "out";
  return "league";
}

/**
 * One row per history entry, newest first (or by fee), with the contract
 * details joined in.
 * @returns {Array<{ key, entry, kind, loan, loanReturn, playerId, playerName, position, age, overall,
 *   nationality, fee, from, to, season, week, live, now, wage, contractYears, expiry, loanTerms }>}
 */
/** Recent means the last RECENT_WEEKS weeks: this week and the two before it. */
export const RECENT_WEEKS = 2;

const seasonLengthOf = (state) => (state?.matches || []).reduce((mx, m) => (m && !m.isCup ? Math.max(mx, m.week || 0) : mx), 0) || 38;

/** Weeks since a deal (null when it carries no date). */
export function weeksAgo(state, e) {
  if (e?.season == null || e?.week == null) return null;
  return ((state.currentSeason || 1) - e.season) * seasonLengthOf(state) + ((state.currentWeek || 1) - e.week);
}

/** Did this deal happen in the last RECENT_WEEKS weeks? */
export const isRecent = (state, e, weeks = RECENT_WEEKS) => {
  const ago = weeksAgo(state, e);
  return ago != null && ago <= weeks;
};

/** The world's deals of the last RECENT_WEEKS weeks as history-shaped entries (newest last). */
export function worldMoveEntries(state, { weeks = RECENT_WEEKS, cap = 600 } = {}) {
  const moves = state?.world?.moves || [];
  const pool = worldPool();
  if (!moves.length || !pool) return [];
  const realNames = state.world?.realNames !== false && state.realNames !== false;
  const teams = state.world?.teams || {};
  const out = [];
  for (let i = moves.length - 1; i >= 0 && out.length < cap; i--) {
    const m = moves[i];
    if (!isRecent(state, { season: m.s, week: m.w }, weeks)) {
      if (m.s < (state.currentSeason || 1)) break; // moves are oldest first
      continue;
    }
    const raw = pool.byId.get(String(m.id));
    if (!raw) continue;
    const row = ageDbRow(raw, Math.max(0, m.s - 1));
    const real = raw.short_name || raw.long_name || "Unknown";
    const from = teams[m.from];
    const to = teams[m.to];
    out.push({
      type: "WORLD",
      world: true,
      playerName: realNames ? real : fakePlayerName(real, raw.nationality),
      playerId: String(m.id),
      fromTeam: from?.name || (realNames ? raw.team_name : "") || "Abroad",
      fromTeamId: m.from,
      fromTeamColor: from?.color || "",
      fromTeamLogoUrl: realNames ? from?.logo || "" : "",
      toTeam: to?.name || "Unknown",
      toTeamId: m.to,
      toTeamColor: to?.color || "",
      toTeamLogoUrl: realNames ? to?.logo || "" : "",
      amount: m.fee || 0,
      loan: !!m.loan,
      season: m.s,
      week: m.w,
      position: row.position,
      overall: row.overall,
      age: row.age,
    });
  }
  return out.reverse();
}

/** A deal with a club outside the career's league (the World filter shows it too). */
function withWorldClub(state, e) {
  if (e?.world || e?.type === "WORLD") return true;
  const league = new Set((state.teams || []).filter((t) => !t.guest).map((t) => String(t.id)));
  const out = (id) => id != null && !league.has(String(id)) && !!state.world?.teams?.[String(id)];
  return out(e?.fromTeamId) || out(e?.toTeamId);
}

/**
 * Rows of the Recent view: every deal of the last RECENT_WEEKS weeks — the
 * manager's, the league's and (All / Loans / World) the rest of the world's.
 */
export function recentTransferRows(state, { filter = "all", query = "", sort = "date", dir = "desc", weeks = RECENT_WEEKS } = {}) {
  const own = (Array.isArray(state?.transferHistory) ? state.transferHistory : []).filter((e) => isRecent(state, e, weeks));
  const world = ["all", "loan", "world"].includes(filter) ? worldMoveEntries(state, { weeks }) : [];
  const hist = filter === "world" ? [...own.filter((e) => withWorldClub(state, e)), ...world] : [...own, ...world];
  const q = norm(query).trim();
  const rows = [];
  hist.forEach((e, i) => {
    if (!e || !e.playerName) return;
    const kind = e.type === "WORLD" ? "world" : moveKind(e, state.playerTeam);
    const loan = !!e.loan;
    const loanReturn = loan && kind === "out" && !(e.amount > 0);
    if (filter === "in" && kind !== "in") return;
    if (filter === "out" && kind !== "out") return;
    if (filter === "loan" && !loan) return;
    if (filter === "league" && kind !== "league") return;
    if (q && !norm(e.playerName).includes(q) && !norm(e.fromTeam).includes(q) && !norm(e.toTeam).includes(q)) return;

    const found = findLivePlayer(state, e.playerId);
    const p = found?.player;
    const from = clubInfo(state, e.fromTeamId, e.fromTeam, e.fromTeamColor, e.fromTeamLogoUrl);
    const to = clubInfo(state, e.toTeamId, e.toTeam, e.toTeamColor, e.toTeamLogoUrl);
    // Contract details are only his current ones: say where he is now when he has moved on
    const now = found ? clubInfo(state, found.team.id, found.team.name) : null;
    const stillThere = !!found && String(found.team.id) === String(e.toTeamId);
    const l = p?.isLoan && stillThere ? p.loan : null;
    rows.push({
      key: `${i}_${e.playerId ?? e.playerName}_${e.season ?? 0}_${e.week ?? 0}`,
      index: i,
      entry: e,
      kind,
      loan,
      loanReturn,
      playerId: e.playerId ?? null,
      playerName: e.playerName,
      position: p?.position || e.position || "",
      originalPositions: p?.originalPositions || "",
      age: p?.age ?? e.age ?? null,
      overall: p?.overall ?? e.overall ?? null,
      nationality: p?.nationality || "",
      fee: e.amount || 0,
      from,
      to,
      season: e.season ?? null,
      week: e.week ?? null,
      timestamp: e.timestamp || 0,
      live: found,
      now: stillThere ? null : now,
      wage: p ? p.wage || 0 : null,
      contractYears: p && !p.isLoan ? p.contract ?? null : null,
      expiry: p && !p.isLoan && p.contract != null ? contractExpiry(p.contract, state.currentSeason) : null,
      loanTerms: l
        ? {
            fee: l.fee ?? p.loanFee ?? e.amount ?? 0,
            wageShare: l.wageShare ?? 1,
            fullWage: l.fullWage ?? p.wage ?? 0,
            until: l.endWeek ? `S${l.endSeason ?? state.currentSeason} W${l.endWeek}` : `End of S${l.endSeason ?? state.currentSeason}`,
            parentName: l.parentName || from.name,
          }
        : null,
    });
  });
  const when = (r) => (r.season || 0) * 1000 + (r.week || 0);
  // Within a week the manager's own deals come first, then the newest
  const mine = (r) => (r.kind === "in" || r.kind === "out" ? 1 : 0);
  const newest = (a, b) => when(b) - when(a) || mine(b) - mine(a) || b.timestamp - a.timestamp || b.index - a.index;
  const s = dir === "asc" ? -1 : 1;
  // Fee: ties stay newest first whichever way; Date: ascending = oldest first
  rows.sort((a, b) => (sort === "fee" ? s * (b.fee - a.fee) || newest(a, b) : s * newest(a, b)));
  return rows;
}

/** "$12.5M", "$750K", "Free" */
export function feeText(n) {
  if (!(n > 0)) return "Free";
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M`;
  return `$${Math.round(n / 1000)}K`;
}

/** The headline of a row: "Loan ended", "Loan · $1.2M", "$12.5M", "Free". */
export function rowFeeLabel(r) {
  if (r.loanReturn) return "Loan ended";
  if (r.loan) return `Loan · ${feeText(r.fee)}`;
  return feeText(r.fee);
}

/**
 * The league season is over: the career's league fixtures (not cups,
 * friendlies or summer tournaments) are all played.
 */
export function leagueSeasonOver(state) {
  const league = (state?.matches || []).filter((m) => m && !m.isCup && !m.isFriendly && !m.isTournament);
  return league.length > 0 && league.every((m) => m.played);
}

/**
 * The season's transfer business of every club in the manager's league: one
 * card per club with its signings and departures (loans included, loan
 * returns left out), the fees each way and the net spend. Clubs come in
 * table order. Deals with clubs outside the league count for the league club
 * only; a deal between two league clubs shows on both.
 * @returns {Array<{ team: { id, name, color, logoUrl }, ins, outs, spent, received, net, count }>}
 *   ins / outs rows: { key, playerId, playerName, position, age, overall, fee, loan, week, other: { id, name, color, logoUrl } }
 */
export function seasonTransferMoves(state, season = state?.currentSeason) {
  const clubs = (state?.teams || []).filter((t) => t && !t.guest && !t.tournamentSide);
  const order = new Map((state?.league || []).map((r, i) => [String(r.teamId ?? r.id), i]));
  const cards = new Map(
    clubs.map((t) => [
      String(t.id),
      { team: { id: t.id, name: t.name || t.displayName || "Unknown", color: t.teamColor || "", logoUrl: t.teamLogoUrl || "" }, ins: [], outs: [], spent: 0, received: 0, net: 0, count: 0 },
    ]),
  );
  const own = state?.playerTeam != null ? String(state.playerTeam) : null;
  (Array.isArray(state?.transferHistory) ? state.transferHistory : []).forEach((e, i) => {
    if (!e || e.season !== season || !e.playerName) return;
    const loan = !!e.loan;
    if (e.loanReturn) return; // the end of a loan isn't a move
    // The manager's own entries may carry only one side
    const fromId = e.fromTeamId != null ? String(e.fromTeamId) : e.type === "OUT" ? own : null;
    const toId = e.toTeamId != null ? String(e.toTeamId) : e.type === "IN" ? own : null;
    const fee = e.amount || 0;
    const base = {
      playerId: e.playerId ?? null,
      playerName: e.playerName,
      position: e.position || "",
      age: e.age ?? null,
      overall: e.overall ?? null,
      fee,
      loan,
      week: e.week ?? null,
    };
    const to = toId != null ? cards.get(toId) : null;
    const from = fromId != null ? cards.get(fromId) : null;
    if (to) {
      to.ins.push({ ...base, key: `in_${i}`, other: clubInfo(state, fromId, e.fromTeam, e.fromTeamColor, e.fromTeamLogoUrl) });
      to.spent += fee;
    }
    if (from) {
      from.outs.push({ ...base, key: `out_${i}`, other: clubInfo(state, toId, e.toTeam, e.toTeamColor, e.toTeamLogoUrl) });
      from.received += fee;
    }
  });
  const out = [...cards.values()].map((c) => {
    const byWeek = (a, b) => (a.week || 0) - (b.week || 0);
    c.ins.sort(byWeek);
    c.outs.sort(byWeek);
    return { ...c, net: c.received - c.spent, count: c.ins.length + c.outs.length };
  });
  out.sort((a, b) => (order.get(String(a.team.id)) ?? 99) - (order.get(String(b.team.id)) ?? 99) || a.team.name.localeCompare(b.team.name));
  return out;
}
