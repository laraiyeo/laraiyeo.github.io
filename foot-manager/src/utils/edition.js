/**
 * edition.js — which season's database a career is played on.
 *
 * Careers started before the FC 27 update keep the FC 26 database (player
 * and club ids, ages and the calendar all count from 2025-26); every new
 * career starts in 2026-27 on the FC 27 one. The edition is stored on the
 * career (`state.edition`, absent = 26) and made active whenever that career
 * is loaded, played or read (gameState's reducer, worldPlayers' context);
 * the database layer, the calendar (schedule.BASE_YEAR) and the world pool
 * follow it.
 */
export const EDITIONS = {
  26: { id: 26, baseYear: 2025, db: "football.db", label: "2025/26" },
  27: { id: 27, baseYear: 2026, db: "football27.db", label: "2026/27" },
};
/** New careers and Ultimate Team packs use the newest data. */
export const LATEST_EDITION = 27;

let active = 26;
const listeners = new Set();

export const activeEdition = () => active;
export const editionInfo = (id = active) => EDITIONS[id] || EDITIONS[26];
/** The edition a career was started on. */
export const editionOf = (state) => (EDITIONS[state?.edition] ? Number(state.edition) : 26);

export function setActiveEdition(id) {
  const next = EDITIONS[id] ? Number(id) : 26;
  if (next === active) return active;
  active = next;
  listeners.forEach((fn) => fn(EDITIONS[active]));
  return active;
}
export function onEdition(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
