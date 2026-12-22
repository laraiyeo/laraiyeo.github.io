/**
 * leagueAlumni.js — players who leave the career's squads keep what they did
 * there.
 *
 * Only the career's own league lives in state.teams; everyone else is rebuilt
 * from the database and the world's simulation (worldSim.js), which only plays
 * out the OTHER leagues. So a player who leaves the league — his club
 * relegated out of it, released, sold abroad, the manager moving to another
 * country — would lose every season he played in it: the world never played
 * those matches. His record there is kept here, compactly, when he goes:
 *
 *   state.leagueAlumni = { [playerId]: { s, cs, aw } }
 *     s   the season he left
 *     cs  his competition lines (compStats shape) with appearances
 *     aw  his season awards (player.awards)
 *
 * withAlumni(state, player) lays the record back onto a player object: the
 * player screen of a world player (worldSim.worldSimPlayer), and a player who
 * comes back into the league (careerStats.withWorldHistory).
 */

const str = (v) => (v == null ? "" : String(v));

/** Players kept at most (the ones who left longest ago go first). */
export const ALUMNI_CAP = 1500;

// Actions that replace the whole career: nobody "left" anything
const SKIP = new Set(["LOAD_GAME", "INITIALIZE_GAME", "INITIALIZE_GAME_WITH_DATA", "INIT_WORLD"]);

const isCareerSquad = (t) => t && !t.guest && !t.tournamentSide;

/** His competition lines worth keeping: every line with an appearance. */
function keptLines(compStats) {
  let out = null;
  for (const [s, lines] of Object.entries(compStats || {})) {
    const keep = (lines || []).filter((l) => l && (l.ap || 0) > 0);
    if (keep.length) (out = out || {})[s] = keep;
  }
  return out;
}

/**
 * After an action: the players who were in the career's squads and aren't any
 * more get their record filed. `prev` / `next` are the states around it.
 */
export function noteLeavers(prev, next, action) {
  if (!prev?.teams || !next?.teams || prev.teams === next.teams || !prev.playerTeam) return next;
  if (action && SKIP.has(action.type)) return next;
  // (the outer ADVANCE_SEASON: the inner, closed pass already filed them, awards included)
  if (action?.type === "ADVANCE_SEASON" && !action._closed) return next;
  const now = new Set();
  for (const t of next.teams) if (isCareerSquad(t)) for (const p of t.players || []) now.add(str(p.id));
  let store = null;
  for (const t of prev.teams) {
    if (!isCareerSquad(t)) continue;
    for (const p of t.players || []) {
      const id = str(p.id);
      if (!id || now.has(id)) continue;
      const cs = keptLines(p.compStats);
      const aw = Array.isArray(p.awards) && p.awards.length ? p.awards : null;
      if (!cs && !aw) continue;
      if (!store) store = { ...(next.leagueAlumni || {}) };
      store[id] = { s: prev.currentSeason || 1, ...(cs ? { cs } : {}), ...(aw ? { aw } : {}) };
    }
  }
  if (!store) return next;
  const ids = Object.keys(store);
  if (ids.length > ALUMNI_CAP) {
    ids.sort((a, b) => (store[a].s || 0) - (store[b].s || 0));
    for (const id of ids.slice(0, ids.length - ALUMNI_CAP)) delete store[id];
  }
  return { ...next, leagueAlumni: store };
}

const lineKey = (l) => `${str(l.t)}|${l.k || ""}|${l.n || ""}`;

/**
 * The player with his record from the league laid back in: lines of a season
 * and club he has no line for, and awards he doesn't already carry.
 */
export function withAlumni(state, player) {
  const rec = player ? state?.leagueAlumni?.[str(player.id)] : null;
  if (!rec) return player;
  let compStats = player.compStats || null;
  let awards = player.awards || null;
  let changed = false;
  for (const [s, lines] of Object.entries(rec.cs || {})) {
    const have = compStats?.[s] || [];
    const seen = new Set(have.map(lineKey));
    const add = (lines || []).filter((l) => !seen.has(lineKey(l)));
    if (!add.length) continue;
    compStats = { ...(compStats || {}), [s]: [...have, ...add] };
    changed = true;
  }
  if (rec.aw?.length) {
    const seen = new Set((awards || []).map((a) => `${a.season}|${a.award}`));
    const add = rec.aw.filter((a) => !seen.has(`${a.season}|${a.award}`));
    if (add.length) {
      awards = [...(awards || []), ...add];
      changed = true;
    }
  }
  return changed ? { ...player, compStats, awards } : player;
}
