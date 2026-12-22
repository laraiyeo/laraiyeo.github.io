/**
 * useDeferred — work a screen can show a moment later (a league's top
 * players, a cup's stat boards) runs just after the tap has painted, not
 * during it, so switching a country or a tab responds straight away.
 *
 *   const [rows, pending] = useDeferred(() => leagueLeaders(...), [deps], []);
 *
 * Returns the last result (`initial` until the first one) and whether a newer
 * one is on its way. A result for stale deps is dropped. `compute` errors are
 * logged and give `initial`.
 */
import { useEffect, useRef, useState } from "react";

export default function useDeferred(compute, deps, initial = null) {
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(true);
  const fn = useRef(compute);
  fn.current = compute;
  useEffect(() => {
    let live = true;
    setPending(true);
    const t = setTimeout(() => {
      if (!live) return;
      let out = initial;
      try {
        out = fn.current();
      } catch (e) {
        console.warn("Deferred work failed:", e);
      }
      if (!live) return;
      setValue(out);
      setPending(false);
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return [value, pending];
}
