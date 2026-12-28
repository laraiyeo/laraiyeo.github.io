import { resolveShootout, simulateDetachedMatch } from "./cup";
import { fatiguePenalty, selectionPenalty } from "./fitness";
import { leaderOf, penaltyTaker } from "../engine/matchEvents";
import { isNeutral } from "./venues";
// Match simulation engine for football manager game

// Calculate team strength based on formation and player stats
export const calculateTeamStrength = (team, formation = "4-4-2") => {
  if (!team.players || team.players.length === 0) return 0;

  const positions = getFormationPositions(formation);
  const starters = selectStartingEleven(team.players, positions);

  let totalStrength = 0;
  starters.forEach((player) => {
    // Factor in key attributes based on position
    let playerStrength = player.overall;
    if (player.position === "FWD")
      playerStrength += (player.shooting + player.pace) / 20;
    if (player.position === "MID")
      playerStrength += (player.passing + player.dribbling) / 20;
    if (player.position === "DEF")
      playerStrength += (player.defending + player.physical) / 20;
    if (player.position === "GK") playerStrength += player.defending / 10;

    // Tired legs play below themselves (fitness.js / effectiveOverall.js: up to −15% of OVR)
    const fitness = player.fitness ?? 100;
    const staminaPenalty = fatiguePenalty(fitness, player.overall);
    playerStrength -= staminaPenalty;

    totalStrength += playerStrength;
  });

  return Math.floor(totalStrength / 11);
};

// Calculate quality-adjusted team rating (0-100 scale, amplified for mismatches)
const getTeamQualityRating = (team, formation) => {
  const strength = calculateTeamStrength(team, formation);
  // Clamp to 40-95 range for meaningful scaling
  return Math.max(40, Math.min(95, strength));
};

// Get positions for formation (support all 9 formations)
export const getFormationPositions = (formation) => {
  const formations = {
    "4-4-2": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
    ],
    "4-3-3": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
      "FWD",
    ],
    "3-5-2": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
    ],
    "4-5-1": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "MID",
      "MID",
      "FWD",
    ],
    "5-3-2": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
    ],
    "5-4-1": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "MID",
      "FWD",
    ],
    "3-3-4": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
      "FWD",
      "FWD",
    ],
    "3-4-3": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "MID",
      "MID",
      "FWD",
      "FWD",
      "FWD",
    ],
    "5-2-3": [
      "GK",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "DEF",
      "MID",
      "MID",
      "FWD",
      "FWD",
      "FWD",
    ],
  };

  return formations[formation] || formations["4-4-2"];
};

// Select best starting eleven based on formation
export const selectStartingEleven = (players, positions) => {
  const starters = [];
  // Managers rest exhausted players when there is cover (fitness.js)
  const availablePlayers = [...players]
    .filter((p) => !p.injured && !p.suspended && !p.loanedOut)
    .sort((a, b) => b.overall - selectionPenalty(b.fitness, b.overall) - (a.overall - selectionPenalty(a.fitness, a.overall)));

  positions.forEach((position) => {
    const player = availablePlayers.find(
      (p) => p.position === position && !starters.includes(p),
    );

    if (player) {
      starters.push(player);
    } else {
      const anyPlayer = availablePlayers.find((p) => !starters.includes(p));
      if (anyPlayer) starters.push(anyPlayer);
    }
  });

  return starters.slice(0, 11);
};

// ─── Best Formation Selection for AI ──────────────────────────────────────────
const ALL_FORMATIONS = [
  "4-4-2",
  "4-3-3",
  "3-5-2",
  "4-5-1",
  "5-3-2",
  "5-4-1",
  "3-3-4",
  "3-4-3",
  "5-2-3",
];

export const selectBestFormation = (team) => {
  if (!team?.players?.length) return "4-4-2";
  let bestFormation = null;
  let bestScore = -Infinity;

  for (const fm of ALL_FORMATIONS) {
    const positions = getFormationPositions(fm);
    const starters = selectStartingEleven(team.players, positions);
    if (starters.length < 11) continue;

    // Track which slot each player fills using position index as key
    const slotMap = new Map(); // positionIndex → { player, slotPos, natural }
    const tempUsed = new Set();
    // First pass: fill natural positions
    positions.forEach((pos, idx) => {
      const player = starters.find(
        (p) => p.position === pos && !tempUsed.has(p.id),
      );
      if (player) {
        slotMap.set(idx, { player, slotPos: pos, natural: true });
        tempUsed.add(player.id);
      }
    });
    // Second pass: fill remaining slots with any unused starter
    positions.forEach((pos, idx) => {
      if (slotMap.has(idx)) return;
      const player = starters.find((p) => !tempUsed.has(p.id));
      if (player) {
        slotMap.set(idx, { player, slotPos: pos, natural: false });
        tempUsed.add(player.id);
      }
    });

    let score = 0;
    let outOfPositionCount = 0;
    for (const [, { player: p, slotPos, natural }] of slotMap) {
      const fitness = p.fitness ?? 100;
      const staminaPenalty = fatiguePenalty(fitness, p.overall);
      let pScore = p.overall - staminaPenalty;
      // Position-specific bonuses (bigger impact)
      if (p.position === "FWD") pScore += (p.shooting + p.pace) / 12;
      if (p.position === "MID") pScore += (p.passing + p.dribbling) / 14;
      if (p.position === "DEF") pScore += (p.defending + p.physical) / 14;
      if (p.position === "GK") pScore += p.defending / 8;
      // Out-of-position penalty (only if actually playing wrong position)
      if (!natural) {
        pScore *= 0.82;
        outOfPositionCount++;
      }
      score += pScore;
    }

    // Small penalty for extreme formations to encourage balance
    const attackBias = {
      "3-3-4": 3,
      "3-4-3": 2,
      "4-3-3": 1,
      "5-2-3": 1,
      "4-4-2": 0,
      "4-5-1": -1,
      "3-5-2": 0,
      "5-3-2": -2,
      "5-4-1": -2,
    };
    const bias = Math.abs(attackBias[fm] || 0);
    score -= bias * 1;

    if (score > bestScore) {
      bestScore = score;
      bestFormation = fm;
    }
  }
  return bestFormation || "4-4-2";
};

// ─── Intensity / Mentality Modifiers ─────────────────────────────────────────
export const getTacticsModifiers = (team) => {
  const intensity = team?.intensity ?? 50;
  const mentality = team?.mentality || "neutral";

  // Intensity: 0% → -0.5, 25% → -0.25, 50% → 0, 75% → +0.25, 100% → +0.5
  const intensityMod = (intensity - 50) / 100; // -0.5 to +0.5

  // Mentality: defensive → -0.5, neutral → 0, attacking → +0.5
  const mentalityMod =
    mentality === "offensive" ? 0.5 : mentality === "defensive" ? -0.5 : 0;

  // Energy drain multiplier: base 2 + modifiers
  const energyDrainRate = 2 + intensityMod + mentalityMod;

  // Possession bias: attacking = more possession attempts but riskier
  // Defending = less possession but more solid
  const possessionBias = intensityMod + mentalityMod * 0.5; // -0.75 to +0.75

  // Attack chance multiplier: higher = more shots/chances
  const attackMultiplier = 1 + (intensityMod + mentalityMod) * 0.4;

  // Error multiplier: higher intensity/attacking = more mistakes
  const errorMultiplier = 1 + Math.max(0, intensityMod + mentalityMod) * 0.3;

  // Defensive solidity: higher when defensive/low intensity
  const defensiveMultiplier = 1 - (intensityMod + mentalityMod) * 0.2;

  return {
    energyDrainRate,
    possessionBias,
    attackMultiplier,
    errorMultiplier,
    defensiveMultiplier,
    intensityMod,
    mentalityMod,
  };
};

// ─── Weighted Player Selection (stat-based) ──────────────────────────────────
const weightedPick = (players, statFn, exclude = []) => {
  const eligible = players.filter(
    (p) => !exclude.includes(p) && !p.injured && !p.suspended,
  );
  if (eligible.length === 0) return null;

  const weights = eligible.map((p) => Math.max(1, statFn(p)));
  const total = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * total;

  for (let i = 0; i < eligible.length; i++) {
    r -= weights[i];
    if (r <= 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
};

// Scorer weight: shooting + pace + overall (forwards heavily favored).
// The overall term is squared so elite attackers dominate the shot share
// inside their own team instead of every forward getting an equal look.
const scorerWeight = (p) => {
  const ovr = p.overall || 50;
  const base =
    Math.pow(ovr / 50, 2.2) * 22 +
    (p.shooting || 50) * 0.35 +
    (p.pace || 50) * 0.15 +
    (p.dribbling || 50) * 0.1;
  // Position multiplier: FWD ×3, MID ×1.5, DEF ×0.4, GK ×0.05
  const posMul =
    p.position === "FWD"
      ? 3
      : p.position === "MID"
        ? 1.5
        : p.position === "DEF"
          ? 0.4
          : 0.05;
  return base * posMul;
};

// Assister weight: passing + dribbling + overall (midfielders favored)
const assisterWeight = (p) => {
  const ovr = p.overall || 50;
  const base =
    Math.pow(ovr / 50, 1.8) * 16 +
    (p.passing || 50) * 0.35 +
    (p.dribbling || 50) * 0.2 +
    (p.shooting || 50) * 0.15;
  const posMul =
    p.position === "MID"
      ? 2.5
      : p.position === "FWD"
        ? 1.8
        : p.position === "DEF"
          ? 0.6
          : 0.05;
  return base * posMul;
};

// Defensive event weight: defending + physical + overall
const defensiveWeight = (p) => {
  const base =
    p.overall * 0.3 +
    (p.defending || 50) * 0.4 +
    (p.physical || 50) * 0.2 +
    (p.pace || 50) * 0.1;
  const posMul =
    p.position === "DEF"
      ? 3
      : p.position === "MID"
        ? 1.5
        : p.position === "FWD"
          ? 0.3
          : 0.05;
  return base * posMul;
};

// Simulate a single match
// edge: { teamId, by } — quality points for that club (the career's difficulty: difficulty.simEdge)
export const simulateMatch = (homeTeam, awayTeam, teams, { neutral = false, edge = null } = {}) => {
  const home = teams.find((t) => t.id === homeTeam);
  const away = teams.find((t) => t.id === awayTeam);

  if (!home || !away) return null;

  // Auto-select best formation for AI teams
  const homeFormation = selectBestFormation(home);
  const awayFormation = selectBestFormation(away);

  // Tactics modifiers
  const homeMods = getTacticsModifiers(home);
  const awayMods = getTacticsModifiers(away);

  // Quality ratings (0-100, clamped)
  const edgeOf = (id) => (edge && String(edge.teamId) === String(id) ? edge.by || 0 : 0);
  const homeQuality = getTeamQualityRating(home, homeFormation) + (neutral ? 0 : 1.5) + edgeOf(homeTeam); // Home advantage
  const awayQuality = getTeamQualityRating(away, awayFormation) + edgeOf(awayTeam);

  // Formation matchup bonus
  const formationBonus = getFormationMatchupBonus(homeFormation, awayFormation);
  const adjHomeQ = homeQuality + formationBonus.home;
  const adjAwayQ = awayQuality + formationBonus.away;

  // Quality difference (positive = home better)
  const qualityDiff = adjHomeQ - adjAwayQ;

  // ── Possession: exponential curve ──
  // 85 vs 60 → ~72/28, 80 vs 75 → ~57/43
  const homeControlChance = Math.max(
    0.18,
    Math.min(
      0.82,
      0.5 +
        Math.tanh(qualityDiff / 11) * 0.34 +
        homeMods.possessionBias * 0.04 -
        awayMods.possessionBias * 0.04,
    ),
  );

  // ── Goal expectancy: exponential quality scaling ──
  // A 25-point gap should be a rout; a 5-point gap a narrow edge.
  // 85 vs 60 → ~5.2 total, 80 vs 75 → ~2.9 total
  const gap = Math.abs(qualityDiff);
  const baseExpectancy = 2.45 + Math.pow(gap / 8, 1.75) * 0.42;
  const homeShare = Math.max(
    0.08,
    Math.min(0.92, 0.5 + Math.tanh(qualityDiff / 13) * 0.42),
  );

  const homeGoalExpectancy = Math.max(
    0.12,
    baseExpectancy * homeShare * homeMods.attackMultiplier,
  );
  const awayGoalExpectancy = Math.max(
    0.12,
    baseExpectancy * (1 - homeShare) * awayMods.attackMultiplier,
  );

  const homeGoals = generateGoals(homeGoalExpectancy);
  const awayGoals = generateGoals(awayGoalExpectancy);

  const events = generateMatchEvents(
    homeTeam,
    awayTeam,
    homeGoals,
    awayGoals,
    teams,
    home,
    away,
    homeFormation,
    awayFormation,
    homeControlChance,
    homeMods,
    awayMods,
  );

  // Update team formations to best formation
  home.formation = homeFormation;
  away.formation = awayFormation;

  return {
    homeTeam,
    awayTeam,
    homeScore: homeGoals,
    awayScore: awayGoals,
    played: true,
    events,
    formations: { [homeTeam]: homeFormation, [awayTeam]: awayFormation },
  };
};

// Formation matchup bonuses (attacking formations score more but concede more)
const getFormationMatchupBonus = (homeForm, awayForm) => {
  const attackBias = {
    "3-3-4": 3,
    "3-4-3": 2,
    "4-3-3": 1,
    "5-2-3": 1,
    "4-4-2": 0,
    "4-5-1": -1,
    "3-5-2": 0,
    "5-3-2": -2,
    "5-4-1": -2,
  };
  const homeAttack = attackBias[homeForm] || 0;
  const awayAttack = attackBias[awayForm] || 0;
  return { home: awayAttack, away: homeAttack }; // Attacking opponent = more space for you
};

// Generate goals using Poisson distribution
const generateGoals = (expectancy) => {
  let goals = 0;
  let probability = Math.exp(-expectancy);
  let cumulativeProbability = probability;
  const random = Math.random();

  while (cumulativeProbability < random) {
    goals++;
    probability *= expectancy / goals;
    cumulativeProbability += probability;
  }

  return Math.min(goals, 8);
};

// Generate match events (improved - comprehensive event types, stat-weighted)
export const generateMatchEvents = (
  homeTeam,
  awayTeam,
  homeGoals,
  awayGoals,
  teams,
  home,
  away,
  homeFormation,
  awayFormation,
  homeControlChance = 0.55,
  homeMods,
  awayMods,
) => {
  if (!home || !away) return [];

  const events = [];
  const usedMinutes = new Set();

  // Helper to get unique minute
  const getMinute = () => {
    let m;
    do {
      m = Math.floor(Math.random() * 90) + 1;
    } while (usedMinutes.has(m));
    usedMinutes.add(m);
    return m;
  };

  // Allow some minutes to have multiple events (realistic)
  const getLooseMinute = () => {
    return Math.floor(Math.random() * 90) + 1;
  };

  const homePlayers = home.players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  const awayPlayers = away.players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  // Select starting XI for each team so we can build the correct bench
  const homeStarters = selectStartingEleven(home.players, getFormationPositions(homeFormation));
  const awayStarters = selectStartingEleven(away.players, getFormationPositions(awayFormation));
  const homeStarterIds = new Set(homeStarters.map((p) => p.id));
  const awayStarterIds = new Set(awayStarters.map((p) => p.id));
  const homeBench = homePlayers.filter((p) => !homeStarterIds.has(p.id));
  const awayBench = awayPlayers.filter((p) => !awayStarterIds.has(p.id));

  // Changes first (1-3 a side, usually after the hour), so that everything
  // below happens to somebody who is on the pitch at that minute
  const changes = { [homeTeam]: [], [awayTeam]: [] };
  for (const [tid, starters, bench] of [
    [homeTeam, homeStarters, homeBench],
    [awayTeam, awayStarters, awayBench],
  ]) {
    if (bench.length === 0) continue;
    const subCount = 1 + Math.floor(Math.random() * 3);
    const used = new Set();
    for (let i = 0; i < subCount; i++) {
      const pool = starters.filter((p) => p.position !== "GK" && !used.has(p.id));
      const out = pool[Math.floor(Math.random() * pool.length)];
      const free = bench.filter((p) => !used.has(p.id));
      const outfield = free.filter((p) => p.position !== "GK");
      const inn = free.find((p) => p.position === out?.position) || outfield[0];
      if (!out || !inn) continue;
      used.add(out.id);
      used.add(inn.id);
      changes[tid].push({ out, in: inn, minute: 60 + Math.floor(Math.random() * 30) });
    }
  }
  const onPitch = (tid, minute = 0) => {
    const xi = tid === homeTeam ? homeStarters : awayStarters;
    const done = changes[tid].filter((c) => c.minute < minute);
    if (!done.length) return xi;
    const off = new Set(done.map((c) => c.out.id));
    return [...xi.filter((p) => !off.has(p.id)), ...done.map((c) => c.in)];
  };
  const outfieldAt = (tid, minute) => onPitch(tid, minute).filter((p) => p.position !== "GK");
  const homeGK = homeStarters.find((p) => p.position === "GK") || homeStarters[0];
  const awayGK = awayStarters.find((p) => p.position === "GK") || awayStarters[0];

  // Generate goals with stat-weighted scorers and assisters (~70% have assists).
  // About one goal in twelve comes from the spot: the designated taker (or the
  // highest overall in the XI) scores it, with no assist. A few penalties are
  // missed too, so the award rate (~0.3 a match) matches the live engine.
  const PEN_GOAL_SHARE = 0.085;
  const PEN_MISS_RATE = 0.035; // per side per match
  for (const [tid, goals, team, oppGK] of [
    [homeTeam, homeGoals, home, awayGK],
    [awayTeam, awayGoals, away, homeGK],
  ]) {
    const takerAt = (minute) => penaltyTaker(outfieldAt(tid, minute), team?.penaltyTaker);
    for (let i = 0; i < goals; i++) {
      const minute = getMinute();
      const squad = onPitch(tid, minute);
      const outfield = outfieldAt(tid, minute);
      const taker = takerAt(minute);
      if (taker && Math.random() < PEN_GOAL_SHARE) {
        events.push({
          type: "goal",
          team: tid,
          player: taker.name,
          minute,
          penalty: true,
          isPenalty: true,
          how: "penalty",
          playerId: taker.id,
        });
        continue;
      }
      // Weight scorer by shooting, pace, overall — forwards much more likely
      const scorer = weightedPick(outfield, scorerWeight);
      const hasAssist = Math.random() < 0.7;
      const assister = hasAssist
        ? weightedPick(
            squad.filter((p) => p.id !== scorer?.id),
            assisterWeight,
          )
        : null;
      if (scorer) {
        events.push({
          type: "goal",
          team: tid,
          player: scorer.name,
          assist: assister?.name || undefined,
          minute,
          isPenalty: false,
          playerId: scorer.id,
          assistId: assister?.id || undefined,
        });
      }
    }
    // A missed (saved or skied) penalty: a shot, never a goal
    const minute = Math.random() < PEN_MISS_RATE ? getMinute() : null;
    const taker = minute ? takerAt(minute) : null;
    if (taker) {
      const saved = oppGK && Math.random() < 0.62;
      events.push({ type: saved ? "shot_on_target" : "shot_off_target", team: tid, player: taker.name, playerId: taker.id, minute, penalty: true });
      events.push({ type: "penalty_missed", team: tid, player: taker.name, playerId: taker.id, minute, saved: !!saved });
      if (saved)
        events.push({ type: "save", team: tid === homeTeam ? awayTeam : homeTeam, player: oppGK.name, playerId: oppGK.id, minute, penaltySave: true });
    }
  }

  // Yellow cards (realistic: 2-4 per match, biased toward defenders/midfielders)
  const yellowCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < yellowCount; i++) {
    const isHome = Math.random() < homeControlChance;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getMinute();
    const teamPlayers = onPitch(teamId, minute);
    const posPool = [
      ...teamPlayers.filter((p) => p.position === "DEF"),
      ...teamPlayers.filter((p) => p.position === "MID"),
      ...teamPlayers.filter((p) => p.position === "FWD"),
    ];
    const player =
      posPool[Math.floor(Math.random() * posPool.length)] ||
      teamPlayers[Math.floor(Math.random() * teamPlayers.length)];
    if (player) {
      events.push({
        type: "yellow_card",
        team: teamId,
        player: player.name,
        playerId: player.id,
        minute,
      });
    }
  }

  // Red cards (MUCH rarer: 3% chance)
  if (Math.random() < 0.03) {
    const isHome = Math.random() < 0.5;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getMinute();
    const teamPlayers = onPitch(teamId, minute);
    const player = teamPlayers[Math.floor(Math.random() * teamPlayers.length)];
    if (player) {
      events.push({
        type: "red_card",
        team: teamId,
        player: player.name,
        playerId: player.id,
        minute,
      });
    }
  }

  // Shot on target events (stat-weighted, quality-scaled)
  const homeModsRef = homeMods || { attackMultiplier: 1, errorMultiplier: 1 };
  const awayModsRef = awayMods || { attackMultiplier: 1, errorMultiplier: 1 };

  // Quality-scaled shot counts: stronger teams get more shots
  const homeShotBase = Math.round((3 + Math.floor(Math.random() * 4)) * homeModsRef.attackMultiplier);
  const awayShotBase = Math.round((3 + Math.floor(Math.random() * 4)) * awayModsRef.attackMultiplier);

  for (const [tid, gk, shotCount] of [
    [homeTeam, awayGK, homeShotBase],
    [awayTeam, homeGK, awayShotBase],
  ]) {
    for (let i = 0; i < shotCount; i++) {
      // Weight shooter by shooting stat
      const minute = getLooseMinute();
      const shooter = weightedPick(
        outfieldAt(tid, minute),
        (p) =>
          p.overall * 0.3 + (p.shooting || 50) * 0.5 + (p.pace || 50) * 0.2,
      );
      if (shooter) {
        events.push({
          type: "shot_on_target",
          team: tid,
          player: shooter.name,
          playerId: shooter.id,
          minute,
        });
        // GK save paired with shot on target
        if (gk && Math.random() < 0.8) {
          events.push({
            type: "save",
            team: tid === homeTeam ? awayTeam : homeTeam,
            player: gk.name,
            playerId: gk.id,
            minute: getLooseMinute(),
          });
        }
      }
    }
  }

  // Shot off target events (quality-scaled)
  for (const [tid, shotCount] of [
    [homeTeam, 1 + Math.floor(Math.random() * 3)],
    [awayTeam, 1 + Math.floor(Math.random() * 3)],
  ]) {
    for (let i = 0; i < shotCount; i++) {
      const minute = getLooseMinute();
      const shooter = weightedPick(
        outfieldAt(tid, minute),
        (p) =>
          p.overall * 0.3 + (p.shooting || 50) * 0.5 + (p.pace || 50) * 0.2,
      );
      if (shooter) {
        events.push({
          type: "shot_off_target",
          team: tid,
          player: shooter.name,
          playerId: shooter.id,
          minute,
        });
      }
    }
  }

  // Corner kicks (4-10 per match, possession-weighted)
  const corners = 4 + Math.floor(Math.random() * 7);
  const homeCorners = Math.round(corners * homeControlChance);
  const awayCorners = corners - homeCorners;
  for (let i = 0; i < homeCorners; i++) {
    events.push({
      type: "corner",
      team: homeTeam,
      minute: getLooseMinute(),
    });
  }
  for (let i = 0; i < awayCorners; i++) {
    events.push({
      type: "corner",
      team: awayTeam,
      minute: getLooseMinute(),
    });
  }

  // Foul events (6-12 per match)
  const foulCount = 6 + Math.floor(Math.random() * 7);
  for (let i = 0; i < foulCount; i++) {
    const isHome = Math.random() < 0.5;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getLooseMinute();
    const teamPlayers = onPitch(teamId, minute);
    const fouler = teamPlayers[Math.floor(Math.random() * teamPlayers.length)];
    if (fouler) {
      events.push({
        type: "foul",
        team: teamId,
        player: fouler.name,
        playerId: fouler.id,
        minute,
      });
    }
  }

  // Offside events (0-3 per match)
  const offsideCount = Math.floor(Math.random() * 4);
  for (let i = 0; i < offsideCount; i++) {
    const isHome = Math.random() < homeControlChance;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getLooseMinute();
    const outfield = outfieldAt(teamId, minute);
    // Offside more likely for forwards
    const player = weightedPick(outfield, (p) =>
      p.position === "FWD" ? 80 : p.position === "MID" ? 30 : 10,
    );
    if (player) {
      events.push({
        type: "offside",
        team: teamId,
        player: player.name,
        playerId: player.id,
        minute,
      });
    }
  }

  // Free kick events (2-5 per match)
  const fkCount = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < fkCount; i++) {
    const isHome = Math.random() < 0.5;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getLooseMinute();
    const outfield = outfieldAt(teamId, minute);
    // The man named for them, else the highest overall
    const taker = leaderOf(outfield, (isHome ? home : away)?.freeKickTaker);
    if (taker) {
      events.push({
        type: "free_kick",
        team: teamId,
        player: taker.name,
        playerId: taker.id,
        minute,
      });
    }
  }

  // Throw in events (3-6 per match)
  const throwCount = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < throwCount; i++) {
    const isHome = Math.random() < homeControlChance;
    events.push({
      type: "throw_in",
      team: isHome ? homeTeam : awayTeam,
      minute: getLooseMinute(),
    });
  }

  // Blocked shot events (1-3 per match, weighted by defending)
  const blockCount = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < blockCount; i++) {
    const isHome = Math.random() < 0.5;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getLooseMinute();
    const outfield = outfieldAt(teamId, minute);
    const blocker = weightedPick(outfield, defensiveWeight);
    if (blocker) {
      events.push({
        type: "blocked_shot",
        team: teamId,
        player: blocker.name,
        playerId: blocker.id,
        minute,
      });
    }
  }

  // Interception events (2-4 per match, weighted by defending)
  const intCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < intCount; i++) {
    const isHome = Math.random() < 0.5;
    const teamId = isHome ? homeTeam : awayTeam;
    const minute = getLooseMinute();
    const outfield = outfieldAt(teamId, minute);
    const player = weightedPick(outfield, defensiveWeight);
    if (player) {
      events.push({
        type: "interception",
        team: teamId,
        player: player.name,
        playerId: player.id,
        minute,
      });
    }
  }

  // Substitution events
  for (const tid of [homeTeam, awayTeam]) {
    for (const c of changes[tid]) {
      events.push({
        type: "substitution",
        team: tid,
        playerOut: c.out.name,
        playerOutId: c.out.id,
        playerIn: c.in.name,
        playerInId: c.in.id,
        player: c.in.name,
        minute: c.minute,
      });
    }
  }

  // Aggregate stats (use actual event counts)
  const homeShotOnTarget = events.filter(e => e.type === "shot_on_target" && e.team === homeTeam).length;
  const awayShotOnTarget = events.filter(e => e.type === "shot_on_target" && e.team === awayTeam).length;
  const homeShotOffTarget = events.filter(e => e.type === "shot_off_target" && e.team === homeTeam).length;
  const awayShotOffTarget = events.filter(e => e.type === "shot_off_target" && e.team === awayTeam).length;

  events.push({
    type: "corners",
    homeTeam,
    awayTeam,
    homeCorners,
    awayCorners,
  });

  events.push({
    type: "stats",
    homeShots: homeShotOnTarget + homeShotOffTarget,
    awayShots: awayShotOnTarget + awayShotOffTarget,
    homeShotsOnTarget: homeShotOnTarget,
    awayShotsOnTarget: awayShotOnTarget,
    homePossession: Math.max(22, Math.min(78, Math.round(homeControlChance * 100))),
    homeFouls: 8 + Math.floor(Math.random() * 8),
    awayFouls: 8 + Math.floor(Math.random() * 8),
  });

  return events.sort((a, b) => (a.minute || 0) - (b.minute || 0));
};

// Update league table after match
export const updateLeagueTable = (league, matchResult, teams) => {
  // Cup ties never count towards the league table
  if (matchResult?.isCup) return league;
  const homeTeam = teams.find((t) => t.id === matchResult.homeTeam);
  const awayTeam = teams.find((t) => t.id === matchResult.awayTeam);

  if (!homeTeam || !awayTeam) return league;

  return league.map((entry) => {
    if (entry.teamId === matchResult.homeTeam) {
      const newEntry = { ...entry };
      newEntry.played++;
      newEntry.goalsFor += matchResult.homeScore;
      newEntry.goalsAgainst += matchResult.awayScore;
      newEntry.goalDifference = newEntry.goalsFor - newEntry.goalsAgainst;

      if (matchResult.homeScore > matchResult.awayScore) {
        newEntry.won++;
        newEntry.points += 3;
      } else if (matchResult.homeScore === matchResult.awayScore) {
        newEntry.drawn++;
        newEntry.points += 1;
      } else {
        newEntry.lost++;
      }

      return newEntry;
    } else if (entry.teamId === matchResult.awayTeam) {
      const newEntry = { ...entry };
      newEntry.played++;
      newEntry.goalsFor += matchResult.awayScore;
      newEntry.goalsAgainst += matchResult.homeScore;
      newEntry.goalDifference = newEntry.goalsFor - newEntry.goalsAgainst;

      if (matchResult.awayScore > matchResult.homeScore) {
        newEntry.won++;
        newEntry.points += 3;
      } else if (matchResult.awayScore === matchResult.homeScore) {
        newEntry.drawn++;
        newEntry.points += 1;
      } else {
        newEntry.lost++;
      }

      return newEntry;
    }

    return entry;
  });
};

// Simulate all matches for a given week
export const simulateWeekMatches = (matches, teams, week, skipTeamId = null, { edge = null } = {}) => {
  // skipTeamId: the manager's club; its other fixture this week (e.g. a cup
  // tie) is played live later, so never auto-simulate it here
  const weekMatches = matches.filter(
    (match) =>
      match.week === week &&
      !match.played &&
      !(skipTeamId && (match.homeTeam === skipTeamId || match.awayTeam === skipTeamId)),
  );

  return weekMatches
    .map((match) => {
      const result = simulateMatch(match.homeTeam, match.awayTeam, teams, { neutral: isNeutral(match), edge });
      // Domestic cup ties against clubs from other divisions (no full squad here)
      const detached = !result && simulateDetachedMatch(match, teams);
      if (detached) return resolveShootout({ ...match, ...detached, played: true }, teams);
      if (!result) {
        console.error("Failed to simulate match:", match);
        return {
          ...match,
          played: true,
          homeScore: 0,
          awayScore: 0,
          events: [],
        };
      }
      return resolveShootout({ ...match, ...result }, teams);
    })
    .filter(Boolean);
};

// ─── AI Match Stat Tracking ─────────────────────────────────────────────────
// Processes AI match events and dispatches UPDATE_PLAYER_STATS for every player.
// Also computes match ratings and returns them for TOTW.
const AI_EMPTY_TALLY = {
  goals: 0,
  assists: 0,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  keyPasses: 0,
  successfulDribbles: 0,
  failedDribbles: 0,
  tacklesWon: 0,
  tacklesAttempted: 0,
  clearances: 0,
  blocks: 0,
  aerialDuelsWon: 0,
  aerialDuelsLost: 0,
  ballRecoveries: 0,
  interceptions: 0,
  shotOnTarget: 0,
  shotOffTarget: 0,
  blockedShots: 0,
  fouls: 0,
  foulsWon: 0,
  passesCompleted: 0,
  passesAttempted: 0,
  longBallsCompleted: 0,
  crossesCompleted: 0,
  bigChancesCreated: 0,
  bigChancesMissed: 0,
  errorsLeadingToGoal: 0,
  goalsConceded: 0,
  cleanSheet: 0,
};

const aiDimRet = (count, fullThreshold, midThreshold) => {
  if (count <= fullThreshold) return count;
  if (count <= midThreshold)
    return fullThreshold + (count - fullThreshold) * 0.75;
  return (
    fullThreshold +
    (midThreshold - fullThreshold) * 0.75 +
    (count - midThreshold) * 0.5
  );
};

const aiComputeMatchRating = (tally, position) => {
  const t = tally || AI_EMPTY_TALLY;
  let r = 6.0;
  const isGK = position === "GK";
  const isDEF = position === "DEF";

  r += aiDimRet(t.goals, 2, 4) * 1.1;
  r += aiDimRet(t.assists, 1, 3) * 0.8;
  r += aiDimRet(t.shotOnTarget, 3, 6) * 0.08;
  r -= aiDimRet(t.shotOffTarget, 3, 6) * 0.05;
  r += aiDimRet(t.blockedShots, 2, 4) * 0.02;
  r += aiDimRet(t.keyPasses, 3, 6) * 0.1;
  r += aiDimRet(t.successfulDribbles, 3, 6) * 0.06;
  r -= aiDimRet(t.failedDribbles || 0, 2, 5) * 0.04;

  const passAcc =
    t.passesAttempted > 0 ? (t.passesCompleted / t.passesAttempted) * 100 : 0;
  if (passAcc > 92) r += 0.3;
  else if (passAcc >= 88) r += 0.2;
  else if (passAcc >= 82) r += 0.1;
  else if (passAcc >= 60) r -= 0.2;
  else if (t.passesAttempted > 0) r -= 0.4;
  r += aiDimRet(t.passesCompleted, 30, 60) * 0.004;

  r += aiDimRet(t.tacklesWon, 3, 6) * 0.1;
  r += aiDimRet(t.interceptions, 3, 6) * 0.1;
  r += aiDimRet(t.clearances, 3, 6) * 0.05;
  r += aiDimRet(t.blockedShots, 2, 4) * 0.1;
  r += aiDimRet(t.aerialDuelsWon, 3, 6) * 0.05;
  r += aiDimRet(t.ballRecoveries, 3, 6) * 0.03;

  if (isGK) {
    r += aiDimRet(t.saves, 3, 6) * 0.12;
    r += (t.cleanSheet || 0) * 0.8;
    r -= (t.goalsConceded || 0) * 0.3;
  }

  r -= aiDimRet(t.fouls, 2, 4) * 0.05;
  r -= t.yellowCards * 0.3;
  r -= t.redCards * 1.5;
  r += 0.1;

  if (isDEF) {
    r += aiDimRet(t.tacklesWon, 3, 6) * 0.03;
    r += aiDimRet(t.clearances, 3, 6) * 0.05;
    r += (t.cleanSheet || 0) * 0.3;
  }

  return Math.round(Math.max(3.0, Math.min(10.0, r)) * 10) / 10;
};

/**
 * Process AI match results: dispatch UPDATE_PLAYER_STATS for all players,
 * generate pass/dribble/tackle stats, compute match ratings.
 * Returns { statActions: array of dispatch payloads, allRatings: array for TOTW }.
 */
// opts.creditScorers: a scorer / assister / booked player the quick sim picked
// from outside the XI counts as a substitute who came on before it (summer
// tournaments: every goal on the scorers' board belongs to someone who played)
export const processAIMatchStats = (aiMatches, teams, season, opts = {}) => {
  const statActions = [];
  const allRatings = [];
  const updatedMatches = [];

  for (const match of aiMatches) {
    if (match.forfeit != null) continue; // nobody played (forfeit.js)
    const homeTeamObj = teams.find((t) => t.id === match.homeTeam);
    const awayTeamObj = teams.find((t) => t.id === match.awayTeam);
    if (!homeTeamObj || !awayTeamObj) continue;

    const events = (match.events || []).filter(
      (e) => e.type !== "stats" && e.type !== "corners",
    );
    const tallies = {};
    const matchRatingEvents = [];
    const ensure = (pid) => {
      if (!tallies[pid]) tallies[pid] = { ...AI_EMPTY_TALLY };
      return tallies[pid];
    };

    const push = (playerId, statType, minute, extra) => {
      if (!playerId) return;
      statActions.push({
        playerId,
        statType,
        week: match.week,
        season,
        minute: minute || 0,
        matchId: match.id,
        ...(extra || {}),
      });
    };

    // Build allParticipants FIRST so we can filter events to only actual participants
    const allParticipantIds = new Set();
    const allParticipantObjs = [];

    [homeTeamObj, awayTeamObj].forEach((team) => {
      // Live matches record the XI that actually started; prefer it so stats
      // and ratings are credited to the right players.
      const lineupIds = match.lineups?.[team.id]?.starters;
      let starters;
      if (lineupIds && lineupIds.length) {
        starters = lineupIds
          .map((id) => team.players.find((p) => p.id === id))
          .filter(Boolean);
      } else {
        const positions = getFormationPositions(match.formations?.[team.id] || team.formation || "4-4-2");
        starters = selectStartingEleven(team.players, positions);
      }

      const allParticipants = [...starters];
      const subbedInIds = new Set();
      const subbedOutMinute = {};
      const subbedInMinute = {};
      events
        .filter((e) => e.type === "substitution" && e.team === team.id)
        .forEach((ev) => {
          if (ev.playerOutId) subbedOutMinute[ev.playerOutId] = ev.minute || 90;
          if (ev.playerInId) {
            const subPlayer = team.players.find((p) => p.id === ev.playerInId);
            if (subPlayer && !allParticipants.some((p) => p.id === subPlayer.id)) {
              allParticipants.push(subPlayer);
              subbedInIds.add(subPlayer.id);
              subbedInMinute[subPlayer.id] = ev.minute || 45;
            }
          }
        });

      if (opts.creditScorers) {
        const inXI = new Set(allParticipants.map((p) => p.id));
        const involved = [];
        for (const e of events) {
          if ((e.team ?? e.teamId) !== team.id) continue;
          if (e.type === "goal" && !e.ownGoal) involved.push([e.playerId, e.minute], [e.assistId, e.minute]);
          else if (e.type === "yellow_card" || e.type === "red_card") involved.push([e.playerId, e.minute]);
        }
        for (const [pid, minute] of involved) {
          if (!pid || inXI.has(pid)) continue;
          const sub = team.players.find((p) => p.id === pid);
          if (!sub) continue;
          inXI.add(pid);
          allParticipants.push(sub);
          subbedInIds.add(pid);
          subbedInMinute[pid] = Math.max(1, Math.min(80, (minute || 60) - 8));
        }
      }

      allParticipants.forEach((p) => {
        allParticipantIds.add(p.id);
        allParticipantObjs.push({
          player: p,
          team,
          isSubIn: subbedInIds.has(p.id),
          outMinute: subbedOutMinute[p.id],
          inMinute: subbedInMinute[p.id],
        });
      });
    });

    // Tally from events — ONLY for players who actually participated
    events.forEach((ev) => {
      const pid = ev.playerId;
      const aid = ev.assistId;
      switch (ev.type) {
        case "goal":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "goal", ev.minute);
            ensure(pid).goals++;
            ensure(pid).shotOnTarget++;
          }
          if (aid && allParticipantIds.has(aid)) {
            push(aid, "assist", ev.minute);
            ensure(aid).assists++;
          }
          break;
        case "shot_on_target":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "shot_on_target", ev.minute);
            ensure(pid).shotOnTarget++;
          }
          break;
        case "shot_off_target":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "shot_off_target", ev.minute);
            ensure(pid).shotOffTarget++;
          }
          break;
        case "save":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "save", ev.minute);
            ensure(pid).saves++;
          }
          break;
        case "yellow_card":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "yellow_card", ev.minute);
            ensure(pid).yellowCards++;
          }
          break;
        case "red_card":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "red_card", ev.minute);
            ensure(pid).redCards++;
          }
          break;
        case "foul":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "foul", ev.minute);
            ensure(pid).fouls++;
          }
          break;
        case "blocked_shot":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "blocked_shot", ev.minute);
            ensure(pid).blockedShots++;
          }
          break;
        case "interception":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "interception", ev.minute);
            ensure(pid).interceptions++;
          }
          break;
        case "substitution":
          if (ev.playerOutId && allParticipantIds.has(ev.playerOutId))
            push(ev.playerOutId, "substitution_off", ev.minute);
          break;
        case "key_pass":
          if (pid && allParticipantIds.has(pid)) {
            push(pid, "key_pass", ev.minute);
            ensure(pid).keyPasses = (ensure(pid).keyPasses || 0) + 1;
          }
          break;
        case "clearance":
          if (pid && allParticipantIds.has(pid)) push(pid, "clearance", ev.minute);
          break;
        case "aerial_duel_won":
          if (pid && allParticipantIds.has(pid)) push(pid, "aerial_duel_won", ev.minute);
          break;
        case "foul_won":
          if (pid && allParticipantIds.has(pid)) push(pid, "foul_won", ev.minute);
          break;
      }
    });
    // Penalty saves & hat-tricks
    events.forEach((ev) => {
      if (ev.type === "save" && ev.penaltySave && ev.playerId && allParticipantIds.has(ev.playerId))
        push(ev.playerId, "penalty_save", ev.minute);
    });
    Object.entries(
      events.filter((e) => e.type === "goal" && e.playerId).reduce((acc, e) => ((acc[e.playerId] = (acc[e.playerId] || 0) + 1), acc), {}),
    ).forEach(([pid, g]) => {
      if (g >= 3 && allParticipantIds.has(pid)) push(pid, "hat_trick", 90);
    });

    // Initialize tallies for all participants
    allParticipantObjs.forEach(({ player }) => ensure(player.id));
    const minsOf = {};
    const full = match.aet ? 120 : 90;

    // Generate stats for actual participants only
    allParticipantObjs.forEach(({ player: p, team, isSubIn, outMinute, inMinute }) => {
        // Calculate correct minutes played
        let mp;
        if (isSubIn) {
          mp = full - (inMinute || 45);
        } else if (outMinute != null) {
          mp = outMinute;
        } else {
          mp = full;
        }
        mp = Math.max(1, mp);
        minsOf[p.id] = mp;

        push(p.id, "appearance", 0);
        push(p.id, "minutes_played", mp, { minutes: mp });

        const t = ensure(p.id);
        const f = mp / 90;
        const rnd = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
        const addN = (type, count) => {
          if (count > 0) push(p.id, type, Math.floor(Math.random() * mp) + 1, { count });
        };
        const pos = p.position;
        // Passing (scaled by minutes and passing ability)
        const passSkill = (p.passing || 60) / 70;
        const passes = Math.round(rnd(pos === "GK" ? 12 : 22, pos === "MID" ? 62 : 44) * f * passSkill);
        const completed = Math.min(passes, Math.round(passes * (0.68 + (p.passing || 60) / 400 + Math.random() * 0.08)));
        t.passesAttempted += passes;
        t.passesCompleted += completed;
        addN("successful_pass", completed);
        addN("failed_pass", passes - completed);
        if (pos !== "FWD") addN("long_pass", Math.round(rnd(1, pos === "GK" ? 9 : 6) * f));
        // Dribbles & skill moves
        if (pos === "FWD" || pos === "MID") {
          const dribbles = Math.round(rnd(1, 5) * f * ((p.dribbling || 60) / 70));
          const succ = Math.round(dribbles * (0.45 + (p.dribbling || 60) / 300));
          t.successfulDribbles += succ;
          t.failedDribbles += dribbles - succ;
          addN("successful_dribble", succ);
          addN("failed_dribble", dribbles - succ);
          if ((p.skillMoves || 2) >= 4) addN("skill_move", rnd(0, 2));
        }
        // Defensive work
        if (pos === "DEF" || pos === "MID") {
          const tackles = Math.round(rnd(1, 5) * f * ((p.defending || 55) / 65));
          const succ = Math.round(tackles * (0.55 + Math.random() * 0.25));
          t.tacklesWon += succ;
          addN("successful_tackle", succ);
          const ints = Math.round(rnd(0, pos === "DEF" ? 4 : 3) * f);
          t.interceptions += ints;
          addN("interception", ints);
          addN("ball_recovery", Math.round(rnd(2, 7) * f));
        }
        if (pos === "DEF") {
          addN("clearance", Math.round(rnd(1, 6) * f));
          addN("aerial_duel_won", Math.round(rnd(0, 4) * f * ((p.physical || 60) / 70)));
        }
        if (pos === "FWD") addN("aerial_duel_won", Math.round(rnd(0, 3) * f * ((p.heightCm || 180) / 182)));
        // Running
        const metres = Math.round((pos === "GK" ? rnd(4200, 5600) : rnd(8800, 12400)) * f * (0.85 + (p.physical || 65) / 450));
        push(p.id, "distance_run", mp, { distance: metres });
        if (pos !== "GK") addN("sprint", Math.round(rnd(8, 30) * f * ((p.pace || 65) / 70)));
        if (mp >= 90) push(p.id, "full_matches", 90);
    });

    // Wins for everyone who played in the winning side
    if (match.homeScore !== match.awayScore) {
      const winner = match.homeScore > match.awayScore ? match.homeTeam : match.awayTeam;
      allParticipantObjs.filter((ap) => ap.team.id === winner).forEach((ap) => push(ap.player.id, "win", 90));
    }

    // Captain, GK stats, and match ratings — grouped by team
    [homeTeamObj, awayTeamObj].forEach((team) => {
      const teamParticipants = allParticipantObjs
        .filter((ap) => ap.team.id === team.id)
        .map((ap) => ap.player);

      // Captain: the man named (a club on auto: its highest overall who started)
      const startedIds = match.lineups?.[team.id]?.starters;
      const cap = leaderOf(startedIds?.length ? teamParticipants.filter((p) => startedIds.includes(p.id)) : teamParticipants, team.captain);
      if (cap) push(cap.id, "captain_game", 0);

      // GK clean sheet / goals conceded
      const gk = teamParticipants.find((p) => p.position === "GK");
      if (gk) {
        const isHome = team.id === match.homeTeam;
        const gc = isHome ? match.awayScore : match.homeScore;
        if (gc === 0) {
          push(gk.id, "clean_sheet", 0);
          ensure(gk.id).cleanSheet = 1;
        }
        push(gk.id, "goals_conceded", 0, { goals: gc });
        ensure(gk.id).goalsConceded = gc;
      }

      // Compute & store match rating for ALL participants (starters + subbed-in)
      teamParticipants.forEach((p) => {
        const tally = tallies[p.id] || AI_EMPTY_TALLY;
        // (player career: his own rating, playercareer/pcMatch.js)
        const rating = match.heroRatings?.[p.id] ?? aiComputeMatchRating(tally, p.position);
        push(p.id, "match_rating", 0, { rating });
        allRatings.push({
          playerId: p.id,
          teamId: team.id,
          teamName: team.name,
          position: p.position,
          rating,
          matchId: match.id,
          playerName: p.name,
        });
        matchRatingEvents.push({
          minute: 90,
          type: "match_rating",
          team: team.id,
          teamId: team.id,
          player: p.name,
          playerId: p.id,
          rating,
          mins: minsOf[p.id] ?? full,
        });
      });
    });

    // Man of the match: the top-rated player of the match (first on ties)
    // gets a persistent `motm` stat, so the count survives season rollover.
    let motmEvt = null;
    for (const e of matchRatingEvents) if (!motmEvt || e.rating > motmEvt.rating) motmEvt = e;
    if (motmEvt) {
      motmEvt.motm = true;
      push(motmEvt.playerId, "motm", 90);
    }

    // Team pass/tackle totals from the generated player stats, so the match
    // report never shows 0 passes for engine-played games
    const teamTotals = [match.homeTeam, match.awayTeam].map((tid) =>
      allParticipantObjs
        .filter((ap) => ap.team.id === tid)
        .reduce(
          (acc, ap) => {
            const t = tallies[ap.player.id] || AI_EMPTY_TALLY;
            acc.passes += t.passesAttempted || 0;
            acc.tackles += t.tacklesWon || 0;
            return acc;
          },
          { passes: 0, tackles: 0 },
        ),
    );
    const prevStats = match.matchStats || {};
    const keepPair = (k, vals) =>
      Array.isArray(prevStats[k]) && (prevStats[k][0] || prevStats[k][1]) ? prevStats[k] : vals;

    // Append match_rating events to the match's events array so
    // PlayerDetailModal can find them when viewing any AI match
    updatedMatches.push({
      ...match,
      matchStats: {
        ...prevStats,
        passes: keepPair("passes", [teamTotals[0].passes, teamTotals[1].passes]),
        tackles: keepPair("tackles", [teamTotals[0].tackles, teamTotals[1].tackles]),
      },
      events: [
        ...(match.events || []).filter((e) => e.type !== "match_rating"),
        ...matchRatingEvents,
      ],
    });
  }

  return { statActions, allRatings, updatedMatches };
};

/**
 * Generate Team of the Week from collected match ratings.
 * Tries all standard formations and picks the one that maximizes
 * total rating while respecting a 3-per-team cap.
 */
export const generateTOTW = (allRatings, week) => {
  if (!allRatings || allRatings.length === 0) return null;

  // Deduplicate: keep highest rating per player
  const byPlayer = {};
  for (const r of allRatings) {
    if (!byPlayer[r.playerId] || r.rating > byPlayer[r.playerId].rating) {
      byPlayer[r.playerId] = r;
    }
  }
  const sorted = Object.values(byPlayer).sort((a, b) => b.rating - a.rating);

  // Formations to try (position counts)
  const FORMATION_OPTIONS = [
    { name: "4-3-3", slots: { GK: 1, DEF: 4, MID: 3, FWD: 3 } },
    { name: "4-4-2", slots: { GK: 1, DEF: 4, MID: 4, FWD: 2 } },
    { name: "3-5-2", slots: { GK: 1, DEF: 3, MID: 5, FWD: 2 } },
    { name: "3-4-3", slots: { GK: 1, DEF: 3, MID: 4, FWD: 3 } },
    { name: "4-5-1", slots: { GK: 1, DEF: 4, MID: 5, FWD: 1 } },
    { name: "5-3-2", slots: { GK: 1, DEF: 5, MID: 3, FWD: 2 } },
    { name: "5-4-1", slots: { GK: 1, DEF: 5, MID: 4, FWD: 1 } },
    { name: "5-2-3", slots: { GK: 1, DEF: 5, MID: 2, FWD: 3 } },
    { name: "3-3-4", slots: { GK: 1, DEF: 3, MID: 3, FWD: 4 } },
  ];

  const MAX_PER_TEAM = 3;

  let bestFormation = null;
  let bestEntries = [];
  let bestTotal = 0;

  for (const fm of FORMATION_OPTIONS) {
    const picked = [];
    const usedIds = new Set();
    const teamCounts = {};

    // Pick players for each position slot, respecting team cap
    for (const pos of ["GK", "DEF", "MID", "FWD"]) {
      const count = fm.slots[pos];
      let filled = 0;
      for (const r of sorted) {
        if (filled >= count) break;
        if (r.position !== pos) continue;
        if (usedIds.has(r.playerId)) continue;
        const tc = teamCounts[r.teamId] || 0;
        if (tc >= MAX_PER_TEAM) continue;
        picked.push(r);
        usedIds.add(r.playerId);
        teamCounts[r.teamId] = tc + 1;
        filled++;
      }
    }

    // If we couldn't fill all 11 with strict position matching, fill with best remaining
    if (picked.length < 11) {
      for (const r of sorted) {
        if (picked.length >= 11) break;
        if (usedIds.has(r.playerId)) continue;
        const tc = teamCounts[r.teamId] || 0;
        if (tc >= MAX_PER_TEAM) continue;
        picked.push(r);
        usedIds.add(r.playerId);
        teamCounts[r.teamId] = tc + 1;
      }
    }

    if (picked.length < 11) continue; // can't fill this formation

    const total = picked.reduce((s, p) => s + p.rating, 0);
    const pickSummary = picked
      .map((p) => `${p.playerName}(${p.rating.toFixed(1)})`)
      .join(", ");

    if (total > bestTotal) {
      bestTotal = total;
      bestFormation = fm.name;
      bestEntries = picked;
    }
  }

  // Fallback: if no formation filled 11 slots, just pick best 11 ignoring formation
  if (bestEntries.length < 11) {
    const picked = [];
    const teamCounts = {};
    for (const r of sorted) {
      if (picked.length >= 11) break;
      const tc = teamCounts[r.teamId] || 0;
      if (tc >= MAX_PER_TEAM) continue;
      picked.push(r);
      teamCounts[r.teamId] = tc + 1;
    }
    bestEntries = picked;
    bestFormation = "4-3-3";
  }

  return { week, formation: bestFormation, entries: bestEntries.slice(0, 11) };
};


// ── Pre-match team talk ───────────────────────────────────────────────────────
// How a talk lands depends on whether we're favourites and where we're playing.
// The result is a small, one-off nudge to the side's match strength (≈ OVR points
// across the XI) — enough to matter in a tight game, never enough to swing a mismatch.
const TALK_BASE = {
  favourite: { assertive: 1.0, calm: 0.6, passionate: 0.2, encouraging: 0 },
  even: { encouraging: 0.8, calm: 0.6, passionate: 0.4, assertive: 0 },
  underdog: { passionate: 1.0, encouraging: 0.6, calm: 0.2, assertive: -0.4 },
};
// A passionate talk feeds off a home crowd; a calm one settles nerves away from home
const TALK_VENUE = {
  home: { passionate: 0.2, assertive: 0.1, calm: -0.1 },
  away: { calm: 0.2, encouraging: 0.1, passionate: -0.1 },
};
const TALK_CONTEXT_LABEL = { favourite: "favourites", even: "an even game", underdog: "underdogs" };

/**
 * @param {string} talk  assertive | passionate | encouraging | calm
 * @param {{ winProb?: number, lossProb?: number, isHome?: boolean }} ctx
 * @returns {{ talk, context, boost, reaction, summary }}
 */
export const preMatchTalkEffect = (talk, { winProb = 0.4, lossProb = 0.3, isHome = true } = {}) => {
  const context = winProb > 0.55 ? "favourite" : lossProb > 0.45 ? "underdog" : "even";
  const raw = (TALK_BASE[context][talk] ?? 0) + (TALK_VENUE[isHome ? "home" : "away"][talk] ?? 0);
  const boost = Math.round(Math.max(-0.6, Math.min(1.2, raw)) * 10) / 10;
  const reaction =
    boost >= 0.8
      ? "The players look fired up and focused."
      : boost >= 0.4
        ? "The squad respond well to your words."
        : boost >= 0
          ? "The message gets a lukewarm reaction."
          : "Some players look unconvinced — that may have backfired.";
  const sign = boost > 0 ? "+" : boost < 0 ? "−" : "±";
  const summary = `Team performance ${sign}${Math.abs(boost).toFixed(1)} for this match (${TALK_CONTEXT_LABEL[context]}, ${isHome ? "at home" : "away"})`;
  return { talk, context, boost, reaction, summary };
};
