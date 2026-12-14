/**
 * worldFlow.js — async glue between the database and the world reducer.
 */
import { gameActions } from "./gameState";
import { planRollover } from "./world";
import { getAllTeams, getPlayersForTeams } from "./database";

/**
 * Close the season. Clubs joining the manager's league after promotion /
 * relegation need their full squads, which are loaded from the database
 * first and handed to ADVANCE_SEASON.
 */
export async function startNextSeason(state, dispatch) {
  let incomingPlayers = [];
  if (state.world) {
    try {
      const plan = planRollover(state);
      const dbIds = plan.incoming.map((id) => plan.world.teams[id]).filter((c) => c && c.dbId != null).map((c) => c.dbId);
      if (dbIds.length) incomingPlayers = (await getPlayersForTeams(dbIds)) || [];
    } catch (e) {
      console.warn("Could not preload promoted/relegated squads:", e);
    }
  }
  dispatch({ type: gameActions.ADVANCE_SEASON, payload: { incomingPlayers } });
}

/** Older saves have no world – build it around their league. */
export async function ensureWorld(state, dispatch) {
  if (!state?.playerTeam || state.world) return;
  try {
    const dbTeams = await getAllTeams();
    if (dbTeams?.length) dispatch({ type: gameActions.INIT_WORLD, payload: { dbTeams } });
  } catch (e) {
    console.warn("World init failed:", e);
  }
}
