/**
 * withPlayerCareer(Screen, PlayerScreen) — a route that shows the player's
 * screen in a player career (state.pc) and the manager's in any other.
 */
import React from "react";
import { useGame } from "../../context/GameContext";
import { lookSeed, setFaceAlias } from "../face/traits";

/** A look he changed after the start is drawn over the one his id was made with. */
export function syncFace(pc) {
  if (!pc?.heroId) return;
  setFaceAlias(pc.heroId, pc.look ? lookSeed(pc.look, String(pc.heroId).replace(/_L[0-9a-z]{9}$/, "")) : null, { quiet: true });
}
export function withPlayerCareer(Screen, PlayerScreen) {
  function PlayerCareerAware(props) {
    const { state } = useGame();
    if (!state.pc) return <Screen {...props} />;
    syncFace(state.pc);
    return <PlayerScreen {...props} />;
  }
  PlayerCareerAware.displayName = PlayerScreen.displayName || PlayerScreen.name;
  return PlayerCareerAware;
}
