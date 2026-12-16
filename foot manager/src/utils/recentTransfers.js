/**
 * recentTransfers.js — the rows of the Transfer Market's "Recent" view.
 *
 * `state.transferHistory` entries only carry the move itself (who, from, to,
 * fee, when). The contract side (wage, years left, loan terms) lives on the
 * player, so each row is joined with the player's current record in the
 * league squads. Pure: no React, tested in _tests/recent_transfers.js.
 */

export const RECENT_FILTERS = [
  { key: "all", label: "All" },
  { key: "in", label: "Signed" },
  { key: "out", label: "Sold" },
  { key: "loan", label: "Loans" },
  { key: "league", label: "League" },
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
export function recentTransferRows(state, { filter = "all", query = "", sort = "date", dir = "desc" } = {}) {
  const hist = Array.isArray(state?.transferHistory) ? state.transferHistory : [];
  const q = norm(query).trim();
  const rows = [];
  hist.forEach((e, i) => {
    if (!e || !e.playerName) return;
    const kind = moveKind(e, state.playerTeam);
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
  const newest = (a, b) => when(b) - when(a) || b.timestamp - a.timestamp || b.index - a.index;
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
