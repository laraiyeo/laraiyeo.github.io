// AI Transfer Logic
// AI teams make infrequent transfers based on team quality and needs, and
// only while a transfer window is open (by the calendar, see aiTransferWindow).
import { seasonStart } from "./schedule";

/**
 * The window AI clubs trade in during `week` of `season`, by the date of the
 * week's Saturday (schedule.js): "summer" from the start of the season to
 * deadline day (1 September), "january" from 1 January to 3 February; null
 * otherwise. (The manager himself may deal all season — the game has no
 * window for him; only the AI clubs keep to these dates.)
 */
export function aiTransferWindow(week, season = 1) {
  const start = seasonStart(season);
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (Math.max(1, week || 1) - 1) * 7, 12);
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 7 || (m === 8 && day <= 1)) return "summer";
  if (m === 0 || (m === 1 && day <= 3)) return "january";
  return null;
}

/**
 * Process AI transfers for a given week.
 * Returns { transfers, updatedTeams } — updatedTeams is the full teams array with
 * immutable updates applied. The caller must use updatedTeams in its state return.
 */
export const processAITransfers = (
  teams,
  currentWeek,
  currentSeason,
  playerTeamId,
) => {
  // Outside the windows the AI clubs don't trade
  if (!aiTransferWindow(currentWeek, currentSeason)) return { transfers: [], updatedTeams: teams };

  // Build a mutable map of teamId -> team so we can apply multiple transfers
  // without re-scanning the full array each time
  const teamMap = {};
  for (const t of teams) {
    teamMap[t.id] = { ...t, players: [...(t.players || [])] };
  }

  // European / cup guest squads are stand-ins for world clubs: they neither buy nor sell
  const aiTeamIds = Object.keys(teamMap).filter((id) => id !== playerTeamId && !teamMap[id].guest);
  const aiTeams = aiTeamIds.map((id) => teamMap[id]);
  const transfers = [];
  const transferredPlayerIds = new Set();

  for (const team of aiTeams) {
    if (!team.players || team.players.length < 11) continue;

    const avgOVR =
      team.players.reduce((s, p) => s + (p.overall || 50), 0) /
      team.players.length;

    // A window lasts a few weeks: the richer the squad, the busier the club
    let transferInterval;
    if (avgOVR >= 80) {
      transferInterval = 1 + Math.floor(Math.random() * 2);
    } else if (avgOVR >= 70) {
      transferInterval = 2 + Math.floor(Math.random() * 2);
    } else {
      transferInterval = 3 + Math.floor(Math.random() * 2);
    }

    const teamHash =
      parseInt(String(team.id).replace(/\D/g, "").slice(0, 4) || "0", 10) || 0;
    const triggerWeek = teamHash % transferInterval;
    if (currentWeek % transferInterval !== triggerWeek) continue;

    if (team.budget < 500000) continue;

    const positionCounts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    const positionOVRs = { GK: [], DEF: [], MID: [], FWD: [] };
    team.players.forEach((p) => {
      const pos = p.position || "MID";
      positionCounts[pos] = (positionCounts[pos] || 0) + 1;
      positionOVRs[pos].push(p.overall || 50);
    });

    let weakestPos = null;
    let weakestAvg = 99;
    for (const pos of ["GK", "DEF", "MID", "FWD"]) {
      const avg =
        positionOVRs[pos].length > 0
          ? positionOVRs[pos].reduce((a, b) => a + b, 0) /
            positionOVRs[pos].length
          : 50;
      const idealCount =
        pos === "GK" ? 2 : pos === "DEF" ? 5 : pos === "MID" ? 5 : 4;
      if (avg < weakestAvg && positionCounts[pos] < idealCount + 2) {
        weakestAvg = avg;
        weakestPos = pos;
      }
    }
    // A line short of bodies (e.g. a single keeper) comes before quality
    const shortPos = ["GK", "DEF", "MID", "FWD"].find((pos) => positionCount(team.players, pos) < MIN_PER_POSITION[pos]);
    if (shortPos) {
      weakestPos = shortPos;
      weakestAvg = positionOVRs[shortPos].length ? positionOVRs[shortPos].reduce((a, b) => a + b, 0) / positionOVRs[shortPos].length : avgOVR - 6;
    }

    if (!weakestPos) continue;

    const teamPlayersSorted = [...team.players].sort(
      (a, b) => (b.overall || 50) - (a.overall || 50),
    );
    const eleventhBestOvr =
      teamPlayersSorted.length >= 11 ? teamPlayersSorted[10]?.overall || 50 : 0;
    const targetOVR = Math.max(weakestAvg + 3, eleventhBestOvr, avgOVR - 2);
    const budget = team.budget * 0.3;

    let bestCandidate = null;
    let bestCandidateTeamId = null;

    for (const otherTeam of aiTeams) {
      if (otherTeam.id === team.id) continue;
      // A club never sells below a playable squad: 18 players and its
      // minimum per line (it used to sell its last goalkeeper)
      if ((otherTeam.players || []).length <= MIN_AI_SQUAD) continue;
      if (positionCount(otherTeam.players, weakestPos) <= MIN_PER_POSITION[weakestPos]) continue;
      for (const player of otherTeam.players || []) {
        if (player.position !== weakestPos) continue;
        if (transferredPlayerIds.has(player.id)) continue;
        if (player.lastTransferSeason === currentSeason) continue;
        if (player.overall < targetOVR - 5 || player.overall > targetOVR + 8)
          continue;
        if (player.value > budget) continue;
        if (player.value < 100000) continue;

        if (!bestCandidate || player.overall > bestCandidate.overall) {
          bestCandidate = player;
          bestCandidateTeamId = otherTeam.id;
        }
      }
    }

    if (!bestCandidate || !bestCandidateTeamId) continue;

    const transferFee = Math.round(
      bestCandidate.value * (0.85 + Math.random() * 0.3),
    );
    if (transferFee > team.budget) continue;

    transferredPlayerIds.add(bestCandidate.id);

    const bestCandidateTeam = teamMap[bestCandidateTeamId];

    // Remove player from selling team
    bestCandidateTeam.players = bestCandidateTeam.players.filter(
      (p) => p.id !== bestCandidate.id,
    );
    bestCandidateTeam.budget += transferFee;

    // Build transferred player with proper game state fields
    const transferredPlayer = {
      ...bestCandidate,
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      fitness: bestCandidate.fitness ?? 100,
      injured: bestCandidate.injured ?? 0,
      suspended: bestCandidate.suspended ?? 0,
      morale: bestCandidate.morale ?? 75,
      statistics: bestCandidate.statistics ?? {},
      lastTransferSeason: currentSeason,
    };

    // Add player to buying team
    team.players = [...team.players, transferredPlayer];
    team.budget -= transferFee;

    // Update player's team history
    const existingHistory = [...(transferredPlayer.teamHistory || [])];
    if (existingHistory.length > 0) {
      const lastIdx = existingHistory.length - 1;
      if (!existingHistory[lastIdx].endSeason) {
        existingHistory[lastIdx] = {
          ...existingHistory[lastIdx],
          endSeason: currentSeason,
          endWeek: currentWeek,
        };
      }
    }
    existingHistory.push({
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      startSeason: currentSeason,
      startWeek: currentWeek,
    });
    transferredPlayer.teamHistory = existingHistory;

    // Update the teamMap entry for the buying team
    teamMap[team.id] = team;

    transfers.push({
      playerId: bestCandidate.id,
      playerName: bestCandidate.name,
      fromTeamId: bestCandidateTeamId,
      fromTeamName: bestCandidateTeam.name || bestCandidateTeam.displayName,
      toTeamId: team.id,
      toTeamName: team.name || team.displayName,
      fee: transferFee,
      position: bestCandidate.position,
      overall: bestCandidate.overall,
    });
  }

  // Rebuild the full teams array in the original order, with updates applied
  const updatedTeams = teams.map((t) => teamMap[t.id] || t);

  return { transfers, updatedTeams };
};

/** Smallest squad an AI club is left with after selling to the manager. */
export const MIN_AI_SQUAD = 18;
/** Fewest players per line a club keeps (two keepers: one can be injured). */
export const MIN_PER_POSITION = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
const positionCount = (players, pos) => (players || []).filter((p) => (p.position || "MID") === pos && !p.loanedOut).length;

/**
 * A club rebuilt from the database (promoted / relegated into the manager's
 * league) may have lost players to other clubs since: its database keepers can
 * be at a rival now. Sign generated players, a little under the squad's level,
 * until every line has its minimum and the squad has MIN_AI_SQUAD players.
 * `makePlayer(position, [lo, hi])` builds them.
 */
export const fillSquadGaps = (team, { makePlayer, season = 1, week = 1 } = {}) => {
  if (!team || typeof makePlayer !== "function") return team;
  const players = [...(team.players || [])];
  const top = [...players].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 14);
  const level = top.length ? Math.round(top.reduce((a, p) => a + (p.overall || 60), 0) / top.length) : 62;
  const added = [];
  const sign = (pos) => {
    const p = makePlayer(pos, [Math.max(40, level - 8), Math.max(41, level - 2)]);
    const n = added.length;
    added.push({
      ...p,
      id: `fill_${team.id}_${season}_${week}_${n}`,
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamHistory: [{ teamId: team.id, teamName: team.name || team.displayName, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", startSeason: season, startWeek: week }],
    });
  };
  for (const pos of ["GK", "DEF", "MID", "FWD"]) {
    while (positionCount([...players, ...added], pos) < MIN_PER_POSITION[pos]) sign(pos);
  }
  const fill = ["DEF", "MID", "FWD", "MID"];
  while (players.length + added.length < MIN_AI_SQUAD) sign(fill[(players.length + added.length) % fill.length]);
  return added.length ? { ...team, players: [...players, ...added] } : team;
};

/**
 * The selling club after the manager signs one of its players: the player
 * leaves the squad, the club is paid the fee, and if that leaves it short it
 * promotes a generated replacement in the same position (a little weaker).
 * `replace: true` always promotes one (custom-squad picks, customSquad.js).
 * `makePlayer(position, [lo, hi])` builds the replacement.
 */
export const sellerAfterSale = (team, player, fee, { makePlayer, season, week, replace = false } = {}) => {
  const players = (team.players || []).filter((p) => String(p.id) !== String(player.id));
  if (players.length === (team.players || []).length) return team;
  let next = { ...team, players, budget: (team.budget || 0) + (fee || 0) };
  const pos = player.position || "MID";
  const short = replace || players.length < MIN_AI_SQUAD || positionCount(players, pos) < (MIN_PER_POSITION[pos] ?? 0);
  if (short && typeof makePlayer === "function") {
    const ovr = player.overall || 60;
    const fresh = makePlayer(player.position || "MID", [Math.max(40, ovr - 9), Math.max(41, ovr - 3)]);
    const history = {
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      startSeason: season,
      startWeek: week,
    };
    next = {
      ...next,
      players: [
        ...players,
        {
          ...fresh,
          id: `rep_${player.id}_${season}_${week}`,
          teamId: team.id,
          teamName: history.teamName,
          teamColor: history.teamColor,
          teamHistory: [history],
          replacementFor: player.id,
        },
      ],
    };
  }
  return next;
};

/**
 * Old saves: before BUY_PLAYER removed a signing from the selling club, a
 * bought player could sit in two squads. Keep him at the manager's club (or the
 * first club that lists him) and drop every other copy.
 */
export function dedupeSquads(teams, keepTeamId) {
  if (!Array.isArray(teams)) return teams;
  const owner = new Map();
  const mine = teams.find((t) => t.id === keepTeamId);
  (mine?.players || []).forEach((p) => owner.set(String(p.id), keepTeamId));
  teams.forEach((t) => (t.players || []).forEach((p) => { if (!owner.has(String(p.id))) owner.set(String(p.id), t.id); }));
  let changed = false;
  const out = teams.map((t) => {
    const seen = new Set();
    const players = (t.players || []).filter((p) => {
      const id = String(p.id);
      if (owner.get(id) !== t.id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (players.length === (t.players || []).length) return t;
    changed = true;
    return { ...t, players };
  });
  return changed ? out : teams;
}
