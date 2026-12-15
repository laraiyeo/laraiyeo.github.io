// AI Transfer Logic
// AI teams make infrequent transfers based on team quality and needs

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
  // Build a mutable map of teamId -> team so we can apply multiple transfers
  // without re-scanning the full array each time
  const teamMap = {};
  for (const t of teams) {
    teamMap[t.id] = { ...t, players: [...(t.players || [])] };
  }

  const aiTeamIds = Object.keys(teamMap).filter((id) => id !== playerTeamId);
  const aiTeams = aiTeamIds.map((id) => teamMap[id]);
  const transfers = [];
  const transferredPlayerIds = new Set();

  for (const team of aiTeams) {
    if (!team.players || team.players.length < 11) continue;

    const avgOVR =
      team.players.reduce((s, p) => s + (p.overall || 50), 0) /
      team.players.length;

    let transferInterval;
    if (avgOVR >= 80) {
      transferInterval = 4 + Math.floor(Math.random() * 3);
    } else if (avgOVR >= 70) {
      transferInterval = 6 + Math.floor(Math.random() * 3);
    } else {
      transferInterval = 8 + Math.floor(Math.random() * 3);
    }

    const teamHash =
      parseInt(team.id.replace(/\D/g, "").slice(0, 4) || "0", 10) || 0;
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

/**
 * The selling club after the manager signs one of its players: the player
 * leaves the squad, the club is paid the fee, and if that leaves it short it
 * promotes a generated replacement in the same position (a little weaker).
 * `makePlayer(position, [lo, hi])` builds the replacement.
 */
export const sellerAfterSale = (team, player, fee, { makePlayer, season, week } = {}) => {
  const players = (team.players || []).filter((p) => String(p.id) !== String(player.id));
  if (players.length === (team.players || []).length) return team;
  let next = { ...team, players, budget: (team.budget || 0) + (fee || 0) };
  if (players.length < MIN_AI_SQUAD && typeof makePlayer === "function") {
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
