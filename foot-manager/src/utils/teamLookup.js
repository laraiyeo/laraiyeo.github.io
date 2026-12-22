/**
 * teamLookup.js — find a club by id for display, even when it isn't one of the
 * league clubs in state.teams (European opponents are only "guests" in their
 * match week; afterwards they live in state.euroTeams, and every world club has
 * a summary in state.world.teams).
 */
export function teamById(state, id) {
  if (id === null || id === undefined || !state) return null;
  const teams = state.teams || [];
  const exact = teams.find((t) => t.id === id) || teams.find((t) => String(t.id) === String(id));
  if (exact) return exact;
  const stored = (state.euroTeams || []).find((t) => String(t.id) === String(id));
  if (stored) return stored;
  const w = state.world?.teams?.[String(id)];
  if (!w) return null;
  return {
    id,
    name: w.name,
    shortName: w.short,
    teamColor: w.color,
    teamAwayColor: w.away,
    teamLogoUrl: w.logo,
    reputation: Math.round(w.rating || 60),
    players: [],
    ghost: true,
  };
}
