/**
 * worldFlow.js — async glue between the database and the world reducer.
 */
import { gameActions } from "./gameState";
import { planRollover, missingTiers } from "./world";
import { editionOf } from "./edition";
import { goldenBallLeagues, starsPerClub, awardStarsStale, AWARD_STARS_VERSION } from "./awards";
import { fictionalizePlayerRow } from "./fictional";
import { euroSquadsNeeded } from "./europeFlow";
import { getAllTeams, getPlayersForTeams } from "./database";
import { setWorldContext } from "./worldPlayers";

/**
 * Best players of every club in the Golden Ball leagues (other than the
 * manager's own league, whose players are fully simulated). Loaded once per
 * season into `world.stars`.
 */
export async function ensureAwardStars(state, dispatch) {
  const world = state?.world;
  if (!world || !awardStarsStale(world)) return world?.stars || null;
  setWorldContext(state);
  try {
    const perClub = {};
    const clubs = goldenBallLeagues(world)
      .filter((k) => k !== world.userLeague)
      .flatMap((k) => (world.leagues[k].teams || []).map((id) => ((perClub[id] = starsPerClub(k)), id)))
      .map((id) => world.teams[id])
      .filter((c) => c && c.dbId != null);
    const rows = clubs.length ? (await getPlayersForTeams(clubs.map((c) => c.dbId))) || [] : [];
    const byTeam = {};
    for (const c of clubs) {
      const mine = rows
        .filter((p) => String(p.team_id) === String(c.dbId))
        .sort((a, b) => (b.overall || 0) - (a.overall || 0))
        .slice(0, perClub[c.id] || 4)
        .map((p) => (world.realNames === false ? fictionalizePlayerRow(p, { [String(c.dbId)]: c.name }) : p));
      if (mine.length)
        byTeam[c.id] = mine.map((p) => ({
          id: String(p.player_id),
          name: p.short_name || p.long_name || "Unknown",
          position: p.position || "MID",
          age: p.age || 25,
          overall: p.overall || 70,
          face: world.realNames === false ? "" : p.player_face_url || "",
        }));
    }
    const stars = { season: world.season, v: AWARD_STARS_VERSION, byTeam };
    dispatch({ type: gameActions.SET_WORLD_STARS, payload: stars });
    return stars;
  } catch (e) {
    console.warn("Could not load award stars:", e);
    return null;
  }
}

/**
 * Close the season. Clubs joining the manager's league after promotion /
 * relegation need their full squads, which are loaded from the database
 * first and handed to ADVANCE_SEASON.
 */
export async function startNextSeason(state, dispatch) {
  let incomingPlayers = [];
  setWorldContext(state);
  if (state.world) {
    // The Golden Ball gala needs the other leagues' stars
    await ensureAwardStars(state, dispatch);
    try {
      const plan = planRollover(state);
      const dbIds = plan.incoming.map((id) => plan.world.teams[id]).filter((c) => c && c.dbId != null).map((c) => c.dbId);
      // Their squads as next season starts: the world's loans back home, this season's retirees gone
      setWorldContext({ ...state, currentSeason: (state.currentSeason || 1) + 1, currentWeek: 1 });
      if (dbIds.length) incomingPlayers = (await getPlayersForTeams(dbIds)) || [];
      setWorldContext(state);
    } catch (e) {
      console.warn("Could not preload promoted/relegated squads:", e);
    }
  }
  dispatch({ type: gameActions.ADVANCE_SEASON, payload: { incomingPlayers } });
}

/** Real (database) squads for the manager's upcoming European opponents. */
export async function ensureEuroSquads(state, dispatch) {
  const ids = euroSquadsNeeded(state);
  if (!ids.length) return;
  setWorldContext(state);
  let rows = [];
  try {
    const dbIds = ids.map((id) => state.world.teams[id]?.dbId).filter((x) => x != null);
    rows = (await getPlayersForTeams(dbIds)) || [];
  } catch (e) {
    console.warn("Could not load European opponents:", e);
  }
  // Marks the ids as tried either way, so a club the database lacks keeps its generated squad
  dispatch({ type: gameActions.SET_EURO_SQUADS, payload: { ids, rows } });
}

/** True when a save's world has to be built, or lacks leagues its edition has now. */
export const worldIncomplete = (state) => !!state?.playerTeam && (!state.world || missingTiers(state.world, editionOf(state)).length > 0);

/** Older saves have no world, or not every league – build what is missing around their league. */
export async function ensureWorld(state, dispatch) {
  if (!worldIncomplete(state)) return;
  try {
    setWorldContext(state);
    const dbTeams = await getAllTeams();
    if (dbTeams?.length) dispatch({ type: state.world ? gameActions.EXTEND_WORLD : gameActions.INIT_WORLD, payload: { dbTeams } });
  } catch (e) {
    console.warn("World init failed:", e);
  }
}
