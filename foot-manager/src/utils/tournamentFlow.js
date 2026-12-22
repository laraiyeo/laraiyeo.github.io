/**
 * tournamentFlow.js — the database side of a summer tournament
 * (utils/tournaments.js): the pool the manager picks his 22 from, and the
 * players of every other side, read before TOURNAMENT_START.
 *
 * Pool of a nation: the career's own players of that nationality (as they are
 * now) and the database's, renamed in unlicensed careers. A nation short of
 * players gets generated ones (named for the country) until every position has
 * enough to pick from. A Club World Cup side's pool is that club's squad.
 */
import { getPlayersByNationalities, getPlayersForTeams } from "./database";
import { fictionalizePlayerRow, fakeTeamName, renameRows } from "./fictional";
import { TOURNAMENT_ACTIONS } from "./tournamentMode";
import { fillerRows, SQUAD_SIZE } from "./tournaments";
import { setWorldContext } from "./worldPlayers";

/** What the pool must hold at least, per position. */
export const POOL_MIN = { GK: 4, DEF: 10, MID: 10, FWD: 6 };
const POS = ["GK", "DEF", "MID", "FWD"];
const str = (v) => (v == null ? "" : String(v));

/** Database rows renamed for an unlicensed career (club names as the world shows them). */
// (in fictional.js, so screens can use it without the database)
export { renameRows };

const fromRow = (row, mine = false) => ({
  id: str(row.player_id),
  name: row.short_name || row.long_name || "Unknown",
  position: row.position || "MID",
  role: String(row.original_positions || row.position || "").split(",")[0].trim(),
  age: Number(row.age) || 25,
  overall: Number(row.overall) || 50,
  teamName: row.team_name || "",
  nationality: row.nationality || "",
  face: row.player_face_url || "",
  mine,
  generated: Number(row.player_id) >= 9000000,
  row,
});

const fromPlayer = (p, team, mine) => ({
  id: str(p.id),
  name: p.name,
  position: p.position || "MID",
  role: String(p.originalPositions || p.position || "").split(",")[0].trim(),
  age: p.age || 25,
  overall: p.overall || 50,
  teamName: team?.name || p.teamName || "",
  nationality: p.nationality || "",
  face: p.playerFaceUrl || "",
  mine,
  player: p,
  club: team?.name || "",
});

/** Top up a pool so every position has POOL_MIN players (generated, named for the nation). */
export function topUpPool(items, { seedId, nationality, level }) {
  const have = Object.fromEntries(POS.map((p) => [p, items.filter((it) => it.position === p).length]));
  const need = Object.fromEntries(POS.map((p) => [p, Math.max(0, POOL_MIN[p] - have[p])]).filter(([, n]) => n > 0));
  if (!Object.keys(need).length && items.length >= SQUAD_SIZE + 4) return items;
  const out = [...items];
  for (let k = 0; k < 4 && (Object.keys(need).length || out.length < SQUAD_SIZE + 4); k++) {
    for (const r of fillerRows(`${seedId}_pool${k}`, nationality, Math.round((level || 66) - 4))) {
      if (out.some((it) => it.id === str(r.player_id))) continue;
      if (need[r.position]) {
        need[r.position]--;
        if (!need[r.position]) delete need[r.position];
        out.push(fromRow(r));
      } else if (out.length < SQUAD_SIZE + 4) out.push(fromRow(r));
    }
  }
  return out;
}

/**
 * The manager's pool for the side he picked (pure; `rows` are the database
 * rows already read: that nationality, or that club).
 */
export function poolFromRows(state, rows = []) {
  const T = state?.tournament;
  const e = T?.entrants?.find((x) => x.id === T.userId);
  if (!e) return [];
  const me = state.playerTeam;
  const retired = new Set((state.retiredIds || []).map(str));
  const inState = new Set();
  const items = [];
  // Clubs the manager had before (their players: the "Former clubs" chip)
  const formerIds = new Set((state.managerHistory || []).map((h) => str(h.teamId)).filter((id) => id && id !== str(me)));
  const formerDb = new Set([...formerIds].map((id) => state.world?.teams?.[id]?.dbId).filter((x) => x != null).map(str));
  if (T.kind === "clubs") {
    const live = (state.teams || []).find((t) => str(t.id) === e.clubId && !t.guest);
    if (live) live.players.forEach((p) => items.push(fromPlayer(p, live, live.id === me)));
    else renameRows(state, rows.filter((r) => str(r.team_id) === str(e.dbId))).forEach((r) => items.push(fromRow(r)));
  } else {
    for (const t of state.teams || []) {
      if (t.guest) continue;
      for (const p of t.players || []) {
        if (p.nationality !== e.nation || retired.has(str(p.id))) continue;
        inState.add(str(p.id));
        const it = fromPlayer(p, t, t.id === me);
        items.push(formerIds.has(str(t.id)) ? { ...it, former: true } : it);
      }
    }
    renameRows(
      state,
      rows.filter((r) => r.nationality === e.nation && !inState.has(str(r.player_id)) && !retired.has(str(r.player_id))),
    ).forEach((r) => {
      const it = fromRow(r);
      items.push(formerDb.has(str(r.team_id)) ? { ...it, former: true } : it);
    });
  }
  const seen = new Set();
  const unique = items.filter((it) => !seen.has(it.id) && seen.add(it.id));
  return topUpPool(unique, { seedId: e.id, nationality: e.nation, level: e.rating }).sort((a, b) => b.overall - a.overall);
}

/** Read and build the manager's pool (async: the database). */
export async function loadSquadPool(state) {
  const T = state?.tournament;
  const e = T?.entrants?.find((x) => x.id === T.userId);
  if (!e) return [];
  setWorldContext(state);
  let rows = [];
  try {
    if (T.kind === "clubs") {
      if (e.dbId != null && !(state.teams || []).some((t) => str(t.id) === e.clubId)) rows = (await getPlayersForTeams([e.dbId])) || [];
    } else rows = (await getPlayersByNationalities([e.nation])) || [];
  } catch (err) {
    console.warn("Tournament pool load failed:", err);
  }
  return poolFromRows(state, rows);
}

/** Database rows for every other side (renamed for unlicensed careers). */
export async function loadOpponentRows(state) {
  const T = state?.tournament;
  if (!T) return [];
  const others = T.entrants.filter((e) => e.id !== T.userId);
  setWorldContext(state);
  try {
    if (T.kind === "clubs") {
      const live = new Set((state.teams || []).map((t) => str(t.id)));
      const ids = others.filter((e) => e.dbId != null && !live.has(e.clubId)).map((e) => e.dbId);
      return renameRows(state, ids.length ? (await getPlayersForTeams(ids)) || [] : []);
    }
    return renameRows(state, (await getPlayersByNationalities(others.map((e) => e.nation), 10)) || []);
  } catch (err) {
    console.warn("Tournament squads load failed:", err);
    return [];
  }
}

/** Squad confirmed: read the other sides and start the tournament (the draw). */
export async function startTournamentFlow(state, dispatch, squad) {
  const rows = await loadOpponentRows(state);
  dispatch({ type: TOURNAMENT_ACTIONS.START, payload: { squad, rows } });
}

/** Best 22 of a pool by position (auto-pick): 3 GK, 7 DEF, 7 MID, 5 FWD, best first. */
export function autoPick(pool, already = [], { mineFirst = false } = {}) {
  const quota = { GK: 3, DEF: 7, MID: 7, FWD: 5 };
  const picked = [...already];
  const ids = new Set(picked.map((p) => p.id));
  const count = (pos) => picked.filter((p) => p.position === pos).length;
  const ranked = [...pool].sort((a, b) => (mineFirst ? (b.mine ? 1 : 0) - (a.mine ? 1 : 0) : 0) || b.overall - a.overall);
  for (const pos of POS) {
    for (const it of ranked) {
      if (picked.length >= SQUAD_SIZE || count(pos) >= quota[pos]) break;
      if (it.position !== pos || ids.has(it.id)) continue;
      picked.push(it);
      ids.add(it.id);
    }
  }
  for (const it of ranked) {
    if (picked.length >= SQUAD_SIZE) break;
    if (!ids.has(it.id)) {
      picked.push(it);
      ids.add(it.id);
    }
  }
  return picked.slice(0, SQUAD_SIZE);
}
