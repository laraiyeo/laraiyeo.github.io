/**
 * useMove — signing for a club, or going back to the one that owns him: a club
 * outside the leagues in play needs its squad read from the database first.
 */
import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { foreignJobNeeds } from "../../utils/foreignJob";
import { getPlayersForTeams } from "../../utils/database";
import { setWorldContext } from "../../utils/worldPlayers";
import { PC } from "../../playercareer/pcReducer";

export async function rowsFor(state, teamId) {
  const need = foreignJobNeeds(state, teamId), ids = need?.dbIds || [];
  if (!ids.length) return [];
  setWorldContext(state);
  return (await getPlayersForTeams(ids)) || [];
}
export function useMove(state, dispatch) {
  const [busy, setBusy] = useState(null), on = useRef(false);
  const go = useCallback(async (key, teamId, action) => {
    if (on.current) return false;
    on.current = true;
    setBusy(key);
    try {
      const rows = teamId != null && String(teamId) !== String(state.playerTeam) ? await rowsFor(state, teamId) : [];
      dispatch({ ...action, payload: { ...action.payload, rows } });
      return true;
    } catch (e) {
      Alert.alert("That didn't go through", "The other club's squad couldn't be read. Please try again.");
      return false;
    } finally {
      on.current = false;
      setBusy(null);
    }
  }, [state, dispatch]);
  return {
    busy,
    sign: (offer) => go(offer.id, offer.kind === "renew" ? null : offer.teamId, { type: PC.SIGN, payload: { id: offer.id } }),
    comeBack: () => go("back", state.pc?.returnTo?.teamId, { type: PC.RETURN, payload: {} }),
  };
}
