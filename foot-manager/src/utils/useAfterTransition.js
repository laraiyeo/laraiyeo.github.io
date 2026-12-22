/**
 * useAfterTransition — false on the first render of a screen, true once the
 * navigation transition (and any touch/animation in flight) has finished.
 *
 * Screens that build long lists or heavy derived data render their light
 * frame first, so the card slides in straight away, and fill in the heavy part
 * right after (InteractionManager waits for the stack card's animation).
 */
import { useEffect, useState } from "react";
import { InteractionManager } from "react-native";

// Without an interaction manager (server render, tests) everything renders at once
const canWait = () => typeof InteractionManager?.runAfterInteractions === "function";

export default function useAfterTransition() {
  const [ready, setReady] = useState(() => !canWait());
  useEffect(() => {
    if (ready) return undefined;
    let live = true;
    const task = InteractionManager.runAfterInteractions(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
      task?.cancel?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ready;
}
