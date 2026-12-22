/**
 * idle.js — background work that waits for the manager to stop tapping.
 *
 * InteractionManager only knows about animations and touches already in
 * progress, so a job it lets through (the awards race warm-up, an autosave)
 * can still start a moment before the next tap and hold the JS thread while
 * the button waits. The app root reports every touch (noteTouch, App.js);
 * whenIdle runs a job only once the screen has been left alone for a while.
 */
let lastTouch = 0;

/** Called by the app root on every touch / click (capture phase). */
export const noteTouch = () => {
  lastTouch = Date.now();
};

/** Milliseconds since the last touch. */
export const idleFor = () => Date.now() - lastTouch;

/**
 * Run `fn` once nothing has been touched for `quiet` ms (checked every
 * `step` ms). `maxWait` forces it through on a screen that is never left
 * alone (saves must land eventually). Returns a cancel function.
 */
export function whenIdle(fn, { quiet = 2500, maxWait = Infinity, step = 400 } = {}) {
  const start = Date.now();
  let timer = null;
  let done = false;
  // Next look: when the quiet spell could be over, but no later than maxWait
  const wait = (min) => Math.max(0, Math.min(Math.max(min, quiet - idleFor()), maxWait - (Date.now() - start)));
  const tick = () => {
    if (done) return;
    if (idleFor() >= quiet || Date.now() - start >= maxWait) {
      done = true;
      fn();
      return;
    }
    timer = setTimeout(tick, wait(step));
  };
  timer = setTimeout(tick, wait(0));
  return () => {
    done = true;
    if (timer) clearTimeout(timer);
  };
}
