/**
 * knownPlayers.js — players who have been through the manager's club are
 * known for what they are.
 *
 * The scouting bands (scouting.js) already drop for anyone who has been at
 * the club. But a player who leaves for a club outside the career's league
 * (a loanee going back to his club abroad, a sale abroad, a release) drops
 * out of the live squads: the market rebuilds him from the database, as the
 * world's ageing has him — not the player the manager worked with. So when
 * he leaves, his figures are kept here:
 *
 *   state.knownPlayers = { [playerId]: { s, w, y, overall, potential, age,
 *     position, pace, shooting, passing, defending, dribbling, physical,
 *     value, wage, lastFee, positionRatings } }
 *     s, w  season and week he left; y  the world's New Years then
 *           (worldPlayers.worldYearsOf)
 *
 * withKnown(state, player) lays them back onto a market player who isn't in
 * a live squad, aged through any New Years since (worldPlayers.ageDbRow).
 */
import { ageDbRow, worldYearsOf } from "./worldPlayers";

/** Players kept at most (the ones who left longest ago go first). */
export const KNOWN_CAP = 400;

const SKIP = new Set(["LOAD_GAME", "INITIALIZE_GAME", "INITIALIZE_GAME_WITH_DATA", "INIT_WORLD"]);
const ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];
const str = (v) => (v == null ? "" : String(v));
const isCareerSquad = (t) => t && !t.guest && !t.tournamentSide;

/** What is kept of a player. */
export function knownSnapshot(p, state) {
  const out = {
    s: state?.currentSeason || 1,
    w: state?.currentWeek || 1,
    y: worldYearsOf(state),
    overall: p.overall,
    potential: p.potential ?? p.overall,
    age: p.age,
    position: p.position,
    value: p.value,
    wage: p.loan?.fullWage ?? p.wage,
    ...(p.lastFee ? { lastFee: p.lastFee } : {}),
  };
  ATTRS.forEach((k) => p[k] != null && (out[k] = p[k]));
  if (p.positionRatings && typeof p.positionRatings === "object") out.positionRatings = p.positionRatings;
  // Who he is, so he can be put back on the market even when the database
  // can't (a player of the manager's first squad sold abroad: the market
  // query leaves out the club's own rows)
  const card = {};
  CARD.forEach((k) => p[k] != null && p[k] !== "" && (card[k] = p[k]));
  if (Array.isArray(p.teamHistory)) card.teamHistory = p.teamHistory.slice(-6);
  out.card = card;
  return out;
}

const CARD = ["name", "nationality", "preferredFoot", "heightCm", "weightKg", "skillMoves", "weakFoot", "playerTags", "playerTraits", "originalPositions", "playerFaceUrl", "jerseyNumber"];

/**
 * Known players who are on no market list and in no career squad (sold
 * abroad from the manager's first squad, mostly): market entries for them,
 * with their kept figures. `haveIds` = ids already on the market. Their club
 * is left to the market's world-moves sync (worldPlayers.setWorldContext).
 */
export function knownMarketEntries(state, haveIds = new Set()) {
  const store = state?.knownPlayers;
  if (!store) return [];
  const away = new Set([...(state.freeAgents || []).map((p) => str(p.id)), ...(state.retiredIds || []).map(str)]);
  for (const t of state.teams || []) if (isCareerSquad(t)) for (const p of t.players || []) away.add(str(p.id));
  for (const e of state.loansAbroad || []) if (e?.player?.id != null) away.add(str(e.player.id));
  const out = [];
  for (const [id, rec] of Object.entries(store)) {
    if (!rec?.card?.name || haveIds.has(id) || away.has(id)) continue;
    const c = rec.card;
    const base = {
      ...c,
      id,
      teamId: "",
      teamName: "Abroad",
      teamColor: "",
      teamLogoUrl: "",
      teamHistory: c.teamHistory || [],
      contract: 3,
      morale: 75,
      fitness: 100,
      suspended: 0,
      suspensionAge: 0,
      injured: 0,
      yellowCardAccumulation: 0,
    };
    out.push(withKnown(state, base));
  }
  return out;
}

/**
 * After an action: players who were in the manager's squad and are now in
 * none of the career's squads (and not out on loan abroad from it) get their
 * figures kept. `prev` / `next` are the states around the action.
 */
export function noteKnownLeavers(prev, next, action) {
  if (!prev?.teams || !next?.teams || prev.teams === next.teams || !prev.playerTeam) return next;
  if (action && SKIP.has(action.type)) return next;
  const mine = prev.teams.find((t) => str(t.id) === str(prev.playerTeam));
  if (!mine?.players?.length) return next;
  const now = new Set();
  for (const t of next.teams) if (isCareerSquad(t)) for (const p of t.players || []) now.add(str(p.id));
  for (const e of next.loansAbroad || []) if (e?.player?.id != null) now.add(str(e.player.id));
  let store = null;
  for (const p of mine.players) {
    const id = str(p?.id);
    if (!id || now.has(id)) continue;
    if (!store) store = { ...(next.knownPlayers || {}) };
    store[id] = knownSnapshot(p, prev);
  }
  if (!store) return next;
  const ids = Object.keys(store);
  if (ids.length > KNOWN_CAP) {
    const when = (id) => (store[id].s || 0) * 60 + (store[id].w || 0);
    ids.sort((a, b) => when(a) - when(b));
    for (const id of ids.slice(0, ids.length - KNOWN_CAP)) delete store[id];
  }
  return { ...next, knownPlayers: store };
}

/**
 * A market player (not in a live squad) with the figures he left the club
 * with, aged through the New Years since. Unchanged when he isn't known.
 */
export function withKnown(state, player) {
  const rec = player ? state?.knownPlayers?.[str(player.id)] : null;
  if (!rec || !Number.isFinite(rec.overall)) return player;
  const years = Math.max(0, worldYearsOf(state) - (rec.y || 0));
  let cur = rec;
  if (years > 0 && rec.age != null) {
    const row = { player_id: str(player.id), age: rec.age, overall: rec.overall, potential: rec.potential, value_eur: rec.value || 0, wage_eur: rec.wage || 0 };
    ATTRS.forEach((k) => rec[k] != null && (row[k === "physical" ? "physic" : k] = rec[k]));
    const aged = ageDbRow(row, years);
    cur = { ...rec, age: aged.age, overall: aged.overall, potential: aged.potential, value: aged.value_eur, wage: aged.wage_eur };
    ATTRS.forEach((k) => {
      const v = aged[k === "physical" ? "physic" : k];
      if (v != null) cur[k] = v;
    });
  }
  const d = (cur.overall || 0) - (rec.overall || 0);
  const pr = rec.positionRatings
    ? Object.fromEntries(Object.entries(rec.positionRatings).map(([k, v]) => [k, Number.isFinite(v) ? Math.max(1, Math.min(99, v + d)) : v]))
    : null;
  const out = { ...player, overall: cur.overall, potential: cur.potential ?? player.potential, age: cur.age ?? player.age, known: true };
  if (cur.position) out.position = cur.position;
  if (cur.value) out.value = cur.value;
  if (rec.lastFee) out.lastFee = rec.lastFee;
  if (cur.wage) out.wage = cur.wage;
  ATTRS.forEach((k) => cur[k] != null && (out[k] = cur[k]));
  if (pr) out.positionRatings = pr;
  return out;
}

/** Ids of players whose figures are kept. */
export const knownIds = (state) => Object.keys(state?.knownPlayers || {});
