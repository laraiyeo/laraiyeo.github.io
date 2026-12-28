/**
 * standings.js — the one league-table order used everywhere.
 *
 * Points, then goal difference, then goals scored, then club name (A→Z) and
 * finally the id (after a mid-season split, the top half stays on top:
 * `split` 0 / 1 on the rows), so two clubs level on everything always come out in the
 * same order whichever screen sorts them. Works on both row shapes in the
 * game: the manager's league entries (`points`, `goalsFor`, `goalsAgainst`,
 * `teamId`) and world-table rows (`pts`, `gf`, `ga`, `id`).
 *
 * The match engine stores `state.league` in this order, and the Home tab,
 * the Standings screen and the world view all sort with it, so they can
 * never disagree.
 */

const pts = (r) => Number(r?.points ?? r?.pts) || 0;
const gf = (r) => Number(r?.goalsFor ?? r?.gf) || 0;
const ga = (r) => Number(r?.goalsAgainst ?? r?.ga) || 0;
const idOf = (r) => String(r?.teamId ?? r?.id ?? "");

export function compareStandings(a, b) {
  return (
    (a?.split != null && b?.split != null ? a.split - b.split : 0) ||
    pts(b) - pts(a) ||
    gf(b) - ga(b) - (gf(a) - ga(a)) ||
    gf(b) - gf(a) ||
    String(a?.name || "").localeCompare(String(b?.name || "")) ||
    (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : 0)
  );
}

/** A sorted copy of a league table (never mutates the input). */
export const sortStandings = (rows) => [...(rows || [])].sort(compareStandings);

/** 1-based position of a club in a table (0 when absent). */
export function standingPosition(rows, teamId) {
  const id = String(teamId);
  return sortStandings(rows).findIndex((r) => idOf(r) === id) + 1;
}
