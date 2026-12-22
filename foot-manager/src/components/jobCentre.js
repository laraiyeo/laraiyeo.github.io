/**
 * jobCentre.js — opens the Job Centre (SackedModal) on demand.
 *
 * A sacked manager isn't thrown into the job offers: the career simply can't
 * go on (the Continue button reads "Job Centre") until a club is chosen.
 * Pressing it — or the sacking mail's button — calls openJobCentre().
 */
const listeners = new Set();

export function openJobCentre() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.warn("Job Centre listener failed:", e);
    }
  });
}

export function onOpenJobCentre(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
