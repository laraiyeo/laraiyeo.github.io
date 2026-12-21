// Badge System Configuration and Logic
export const BADGE_LEVELS = {
  BRONZE: { id: "bronze", name: "Bronze", boost: 1, color: "#CD7F32" },
  SILVER: { id: "silver", name: "Silver", boost: 2, color: "#C0C0C0" },
  GOLD: { id: "gold", name: "Gold", boost: 3, color: "#FFD700" },
  DIAMOND: { id: "diamond", name: "Diamond", boost: 4, color: "#B9F2FF" },
};

export const BADGE_DEFINITIONS = {
  // Shooting Related Badges
  POWER: {
    id: "POWER",
    name: "Power",
    description: "Shooting power and strength",
    statBoost: "shooting",
    icon: "💥",
    requirements: {
      bronze: { shotsOnTarget: 25 },
      silver: { shotsOnTarget: 50 },
      gold: { shotsOnTarget: 75 },
      diamond: { shotsOnTarget: 100, goals: 25 },
    },
  },
  ACCURACY: {
    id: "ACCURACY",
    name: "Accuracy",
    description: "Shot precision and targeting",
    statBoost: "shooting",
    icon: "🎯",
    requirements: {
      bronze: { shotsOnTarget: 20, shotAccuracy: 65 }, // 65% accuracy
      silver: { shotsOnTarget: 40, shotAccuracy: 70 },
      gold: { shotsOnTarget: 60, shotAccuracy: 75 },
      diamond: { shotsOnTarget: 80, shotAccuracy: 80, goals: 30 },
    },
  },
  FINISHER: {
    id: "FINISHER",
    name: "Finisher",
    description: "Clinical finishing ability",
    statBoost: "shooting",
    icon: "🥅",
    requirements: {
      bronze: { goals: 10 },
      silver: { goals: 25 },
      gold: { goals: 50, conversionRate: 20 }, // 20% conversion rate
      diamond: { goals: 75, conversionRate: 25, hatTricks: 3 },
    },
  },

  // Passing Related Badges
  PLAYMAKER: {
    id: "PLAYMAKER",
    name: "Playmaker",
    description: "Vision and passing ability",
    statBoost: "passing",
    icon: "🎭",
    requirements: {
      bronze: { assists: 5, successfulPasses: 200 },
      silver: { assists: 15, successfulPasses: 500 },
      gold: { assists: 30, successfulPasses: 1000 },
      diamond: { assists: 50, successfulPasses: 2000, keyPasses: 100 },
    },
  },
  PASSER: {
    id: "PASSER",
    name: "Passer",
    description: "Consistent passing accuracy",
    statBoost: "passing",
    icon: "⚽",
    requirements: {
      bronze: { successfulPasses: 300, passAccuracy: 70 },
      silver: { successfulPasses: 700, passAccuracy: 75 },
      gold: { successfulPasses: 1500, passAccuracy: 80 },
      diamond: { successfulPasses: 3000, passAccuracy: 85, longPasses: 200 },
    },
  },

  // Defending Related Badges
  DEFENDER: {
    id: "DEFENDER",
    name: "Defender",
    description: "Solid defensive play",
    statBoost: "defending",
    icon: "🛡️",
    requirements: {
      bronze: { tackles: 50, interceptions: 25 },
      silver: { tackles: 120, interceptions: 60 },
      gold: { tackles: 250, interceptions: 125, cleanSheets: 10 },
      diamond: {
        tackles: 400,
        interceptions: 200,
        cleanSheets: 25,
        blockedShots: 50,
      },
    },
  },
  INTERCEPTOR: {
    id: "INTERCEPTOR",
    name: "Interceptor",
    description: "Reading the game and intercepting",
    statBoost: "defending",
    icon: "🚫",
    requirements: {
      bronze: { interceptions: 30 },
      silver: { interceptions: 75 },
      gold: { interceptions: 150, tackleSuccess: 75 },
      diamond: { interceptions: 250, tackleSuccess: 80, recoveries: 200 },
    },
  },

  // Goalkeeping Related Badges
  SHOT_STOPPER: {
    id: "SHOT_STOPPER",
    name: "Shot Stopper",
    description: "Excellent shot-stopping ability",
    statBoost: "goalkeeping",
    icon: "🥅",
    requirements: {
      bronze: { saves: 25 },
      silver: { saves: 60 },
      gold: { saves: 120, savePercentage: 70 },
      diamond: { saves: 200, savePercentage: 75, cleanSheets: 15 },
    },
  },
  SAFE_HANDS: {
    id: "SAFE_HANDS",
    name: "Safe Hands",
    description: "Reliable goalkeeping",
    statBoost: "goalkeeping",
    icon: "🧤",
    requirements: {
      bronze: { cleanSheets: 5, saves: 20 },
      silver: { cleanSheets: 12, saves: 50 },
      gold: { cleanSheets: 25, saves: 100, goalsAgainst: 50 }, // Max 50 goals conceded
      diamond: {
        cleanSheets: 40,
        saves: 180,
        goalsAgainst: 75,
        penaltySaves: 5,
      },
    },
  },

  // Physical/Dribbling Related Badges
  SPEEDSTER: {
    id: "SPEEDSTER",
    name: "Speedster",
    description: "Pace and acceleration",
    statBoost: "pace",
    icon: "💨",
    requirements: {
      bronze: { distanceRun: 100000, sprints: 50 }, // 100km
      silver: { distanceRun: 250000, sprints: 125 },
      gold: { distanceRun: 500000, sprints: 250 },
      diamond: { distanceRun: 1000000, sprints: 500, successfulDribbles: 100 },
    },
  },
  DRIBBLER: {
    id: "DRIBBLER",
    name: "Dribbler",
    description: "Skill and dribbling ability",
    statBoost: "dribbling",
    icon: "🕺",
    requirements: {
      bronze: { successfulDribbles: 25, dribbleSuccess: 60 },
      silver: { successfulDribbles: 60, dribbleSuccess: 70 },
      gold: { successfulDribbles: 120, dribbleSuccess: 80 },
      diamond: { successfulDribbles: 200, dribbleSuccess: 85, skillMoves: 50 },
    },
  },

  // Fitness/Stamina Related Badges
  WORKHORSE: {
    id: "WORKHORSE",
    name: "Workhorse",
    description: "Endurance and fitness",
    statBoost: "stamina",
    icon: "🏃",
    requirements: {
      bronze: { distanceRun: 150000, minutesPlayed: 2000 },
      silver: { distanceRun: 400000, minutesPlayed: 5000 },
      gold: { distanceRun: 800000, minutesPlayed: 10000 },
      diamond: { distanceRun: 1500000, minutesPlayed: 20000, fullMatches: 50 },
    },
  },

  // Leadership Related Badges
  AERIAL: {
    id: "AERIAL",
    name: "Aerial Threat",
    description: "Dominant in the air at both ends",
    statBoost: "physical",
    icon: "🦅",
    requirements: {
      bronze: { aerialDuelsWon: 20 },
      silver: { aerialDuelsWon: 50 },
      gold: { aerialDuelsWon: 100, clearances: 60 },
      diamond: { aerialDuelsWon: 180, clearances: 150 },
    },
  },
  ROCK: {
    id: "ROCK",
    name: "Rock at the Back",
    description: "Clears every ball and blocks every shot",
    statBoost: "defending",
    icon: "🪨",
    requirements: {
      bronze: { clearances: 40 },
      silver: { clearances: 100, blockedShots: 5 },
      gold: { clearances: 200, blockedShots: 15 },
      diamond: { clearances: 350, blockedShots: 30, cleanSheets: 20 },
    },
  },
  ENGINE: {
    id: "ENGINE",
    name: "Box-to-Box Engine",
    description: "Wins the ball back and covers every blade of grass",
    statBoost: "stamina",
    icon: "⚙️",
    requirements: {
      bronze: { recoveries: 60, distanceRun: 150000 },
      silver: { recoveries: 150, distanceRun: 350000 },
      gold: { recoveries: 300, distanceRun: 700000 },
      diamond: { recoveries: 500, distanceRun: 1200000, tackles: 300 },
    },
  },
  CREATOR: {
    id: "CREATOR",
    name: "Chance Creator",
    description: "Unlocks defences with the final ball",
    statBoost: "passing",
    icon: "🔑",
    requirements: {
      bronze: { keyPasses: 15 },
      silver: { keyPasses: 40, assists: 8 },
      gold: { keyPasses: 80, assists: 20 },
      diamond: { keyPasses: 140, assists: 40 },
    },
  },
  HAT_TRICK_HERO: {
    id: "HAT_TRICK_HERO",
    name: "Hat-trick Hero",
    description: "Takes the match ball home",
    statBoost: "shooting",
    icon: "🎩",
    requirements: {
      bronze: { hatTricks: 1 },
      silver: { hatTricks: 3 },
      gold: { hatTricks: 6, goals: 40 },
      diamond: { hatTricks: 10, goals: 80 },
    },
  },
  IRON_MAN: {
    id: "IRON_MAN",
    name: "Iron Man",
    description: "Never misses a game",
    statBoost: "stamina",
    icon: "🦾",
    requirements: {
      bronze: { appearances: 30, fullMatches: 15 },
      silver: { appearances: 80, fullMatches: 45 },
      gold: { appearances: 150, fullMatches: 90 },
      diamond: { appearances: 250, fullMatches: 160 },
    },
  },
  WINNER: {
    id: "WINNER",
    name: "Serial Winner",
    description: "Wherever he plays, his team wins",
    statBoost: "mental",
    icon: "🏆",
    requirements: {
      bronze: { wins: 15 },
      silver: { wins: 40 },
      gold: { wins: 80 },
      diamond: { wins: 150, trophies: 2 },
    },
  },
  CONSISTENT: {
    id: "CONSISTENT",
    name: "Mr Consistent",
    description: "Week in, week out quality",
    statBoost: "mental",
    icon: "📈",
    requirements: {
      bronze: { appearances: 15, avgRating: 6.8 },
      silver: { appearances: 40, avgRating: 7.0 },
      gold: { appearances: 80, avgRating: 7.3 },
      diamond: { appearances: 150, avgRating: 7.6 },
    },
  },
  SHOWBOAT: {
    id: "SHOWBOAT",
    name: "Showboat",
    description: "Skills that get the crowd on its feet",
    statBoost: "dribbling",
    icon: "🪄",
    requirements: {
      bronze: { skillMoves: 10, successfulDribbles: 30 },
      silver: { skillMoves: 30, successfulDribbles: 70 },
      gold: { skillMoves: 60, successfulDribbles: 140 },
      diamond: { skillMoves: 100, successfulDribbles: 220 },
    },
  },
  FOUL_MAGNET: {
    id: "FOUL_MAGNET",
    name: "Foul Magnet",
    description: "Defenders can only stop him illegally",
    statBoost: "dribbling",
    icon: "🧲",
    requirements: {
      bronze: { foulsWon: 15 },
      silver: { foulsWon: 40 },
      gold: { foulsWon: 80 },
      diamond: { foulsWon: 140, successfulDribbles: 150 },
    },
  },
  PENALTY_STOPPER: {
    id: "PENALTY_STOPPER",
    name: "Penalty Stopper",
    description: "Reads the taker every time",
    statBoost: "goalkeeping",
    icon: "🧱",
    requirements: {
      bronze: { penaltySaves: 1 },
      silver: { penaltySaves: 3 },
      gold: { penaltySaves: 6, saves: 100 },
      diamond: { penaltySaves: 10, saves: 200 },
    },
  },
  CAPTAIN: {
    id: "CAPTAIN",
    name: "Captain",
    description: "Leadership and mental strength",
    statBoost: "all", // Special case - boosts all stats
    icon: "👑",
    requirements: {
      bronze: { appearances: 25, captainGames: 10 },
      silver: { appearances: 60, captainGames: 30 },
      gold: { appearances: 120, captainGames: 60, wins: 40 },
      diamond: { appearances: 200, captainGames: 100, wins: 80, trophies: 3 },
    },
  },
};

// Calculate badge progress for a player. Pass the player's career stats when
// checking several badges at once — aggregating them is the expensive part.
export const calculateBadgeProgress = (player, badgeId, careerStats) => {
  const badge = BADGE_DEFINITIONS[badgeId];
  if (!badge) return null;

  const playerStats = careerStats || getPlayerCareerStats(player);
  const progress = {
    bronze: {
      completed: false,
      progress: 0,
      requirements: badge.requirements.bronze,
      detailedProgress: {},
    },
    silver: {
      completed: false,
      progress: 0,
      requirements: badge.requirements.silver,
      detailedProgress: {},
    },
    gold: {
      completed: false,
      progress: 0,
      requirements: badge.requirements.gold,
      detailedProgress: {},
    },
    diamond: {
      completed: false,
      progress: 0,
      requirements: badge.requirements.diamond,
      detailedProgress: {},
    },
  };

  // Check each level
  Object.keys(progress).forEach((level) => {
    const requirements = badge.requirements[level];
    let metRequirements = 0;
    let totalRequirements = Object.keys(requirements).length;

    // Calculate detailed progress for each requirement
    Object.entries(requirements).forEach(([stat, required]) => {
      const playerValue = playerStats[stat] || 0;
      const requirementProgress = Math.min(playerValue, required);
      const requirementPercent = Math.round(
        (requirementProgress / required) * 100
      );

      progress[level].detailedProgress[stat] = {
        current: playerValue,
        required: required,
        progress: requirementPercent,
        completed: playerValue >= required,
      };

      if (playerValue >= required) {
        metRequirements++;
      }
    });

    progress[level].completed = metRequirements === totalRequirements;
    // How far along the tier is: the average of each requirement's own
    // progress (32/50 → 64%), not just the share of requirements fully met.
    // Never shown as 100% until it's actually complete.
    const parts = Object.values(progress[level].detailedProgress);
    const avg = parts.length
      ? parts.reduce((sum, d) => sum + Math.min(1, d.required ? d.current / d.required : 1), 0) / parts.length
      : 0;
    progress[level].progress = progress[level].completed ? 100 : Math.min(99, Math.floor(avg * 100));
  });

  return progress;
};

// Get player's current badges and levels
export const getPlayerBadges = (player) => {
  if (!player.badges) return {};

  return player.badges;
};

// Get stat boost from all player badges
export const getStatBoosts = (player) => {
  const badges = getPlayerBadges(player);
  const boosts = {
    shooting: 0,
    passing: 0,
    defending: 0,
    goalkeeping: 0,
    pace: 0,
    dribbling: 0,
    stamina: 0,
    mental: 0,
    physical: 0,
  };

  Object.entries(badges).forEach(([badgeId, raw]) => {
    const badge = BADGE_DEFINITIONS[badgeId];
    const level = normalizeBadgeLevel(raw);
    if (badge && level) {
      const levelInfo = BADGE_LEVELS[level.toUpperCase()];
      if (levelInfo) {
        if (badge.statBoost === "all") {
          // Captain badge boosts all stats
          Object.keys(boosts).forEach((stat) => {
            boosts[stat] += levelInfo.boost;
          });
        } else {
          boosts[badge.statBoost] += levelInfo.boost;
        }
      }
    }
  });

  return boosts;
};

// Get player career stats (aggregated across all seasons)
export const getPlayerCareerStats = (player) => {
  const stats = {
    // Shooting stats
    goals: 0,
    shotsOnTarget: 0,
    totalShots: 0,
    hatTricks: 0,

    // Passing stats
    assists: 0,
    successfulPasses: 0,
    totalPasses: 0,
    keyPasses: 0,
    longPasses: 0,

    // Defending stats
    tackles: 0,
    interceptions: 0,
    cleanSheets: 0,
    blockedShots: 0,
    recoveries: 0,

    // Goalkeeping stats
    saves: 0,
    goalsAgainst: 0,
    penaltySaves: 0,

    // Physical stats
    distanceRun: 0,
    sprints: 0,
    successfulDribbles: 0,
    totalDribbles: 0,
    skillMoves: 0,

    // General stats
    appearances: 0,
    minutesPlayed: 0,
    captainGames: 0,
    wins: 0,
    fullMatches: 0,
    trophies: 0,

    // Calculated percentages
    shotAccuracy: 0,
    conversionRate: 0,
    passAccuracy: 0,
    tackleSuccess: 0,
    savePercentage: 0,
    dribbleSuccess: 0,
  };

  stats.clearances = 0;
  stats.motm = 0;
  stats.aerialDuelsWon = 0;
  stats.foulsWon = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  // Aggregate stats from all seasons
  if (player.statistics) {
    Object.values(player.statistics).forEach((seasonStats) => {
      // Aggregate direct season stats (more reliable than parsing match events)
      stats.goals += seasonStats.goals || 0;
      stats.assists += seasonStats.assists || 0;
      stats.shotsOnTarget += seasonStats.shotsOnTarget || 0;
      stats.totalShots += seasonStats.totalShots || 0;
      stats.successfulPasses += seasonStats.successfulPasses || 0;
      stats.totalPasses += seasonStats.totalPasses || 0;
      stats.tackles += seasonStats.tackles || 0;
      stats.interceptions += seasonStats.interceptions || 0;
      stats.saves += seasonStats.saves || 0;
      stats.successfulDribbles += seasonStats.successfulDribbles || 0;
      stats.totalDribbles += seasonStats.totalDribbles || 0;
      stats.distanceRun += seasonStats.distanceRun || 0;
      stats.sprints += seasonStats.sprints || 0;
      stats.minutesPlayed += seasonStats.minutesPlayed || 0;
      stats.appearances += seasonStats.appearances || 0;
      stats.keyPasses += seasonStats.keyPasses || 0;
      stats.longPasses += seasonStats.longPasses || 0;
      stats.blockedShots += seasonStats.blockedShots || 0;
      stats.recoveries += seasonStats.recoveries || 0;
      stats.penaltySaves += seasonStats.penaltySaves || 0;
      stats.skillMoves += seasonStats.skillMoves || 0;
      stats.fullMatches += seasonStats.fullMatches || 0;
      stats.hatTricks += seasonStats.hatTricks || 0;
      stats.cleanSheets += seasonStats.cleanSheets || 0;
      stats.goalsAgainst += seasonStats.goalsAgainst || 0;
      stats.captainGames += seasonStats.captainGames || 0;
      stats.wins += seasonStats.wins || 0;
      stats.trophies += seasonStats.trophies || 0;
      stats.clearances += seasonStats.clearances || 0;
      stats.aerialDuelsWon += seasonStats.aerialDuelsWon || 0;
      stats.foulsWon += seasonStats.foulsWon || 0;
      stats.motm += seasonStats.motm || 0;
      ratingSum += seasonStats.matchRating || 0;
      ratingCount += seasonStats.matchRatingCount || 0;
    });
  }
  // Country stats (summer tournaments, utils/intlStats.js) count towards the
  // career. While a tournament is on, its stats already sit in statistics
  // (tournamentView), and only finished tours are in player.intl.
  for (const t of player.intl?.tours || []) {
    stats.goals += t.g || 0;
    stats.assists += t.a || 0;
    stats.appearances += t.ap || 0;
    stats.minutesPlayed += t.mp || 0;
    stats.cleanSheets += t.cs || 0;
    stats.goalsAgainst += t.gc || 0;
    stats.motm += t.motm || 0;
    ratingSum += t.rs || 0;
    ratingCount += t.ap || 0;
  }
  stats.avgRating = ratingCount ? Math.round((ratingSum / ratingCount) * 100) / 100 : 0;

  // Calculate percentages
  if (stats.totalShots > 0) {
    stats.shotAccuracy = Math.round(
      (stats.shotsOnTarget / stats.totalShots) * 100
    );
    stats.conversionRate = Math.round((stats.goals / stats.totalShots) * 100);
  }

  if (stats.totalPasses > 0) {
    stats.passAccuracy = Math.round(
      (stats.successfulPasses / stats.totalPasses) * 100
    );
  }

  if (stats.totalDribbles > 0) {
    stats.dribbleSuccess = Math.round(
      (stats.successfulDribbles / stats.totalDribbles) * 100
    );
  }

  return stats;
};

// Award badge to player
export const awardBadge = (player, badgeId, level) => {
  if (!player.badges) {
    player.badges = {};
  }

  const currentLevel = normalizeBadgeLevel(player.badges[badgeId]);
  const levelHierarchy = BADGE_TIERS;
  const newLevelIndex = levelHierarchy.indexOf(level.toLowerCase());
  const currentLevelIndex = currentLevel
    ? levelHierarchy.indexOf(currentLevel)
    : -1;

  // Only award if it's a higher level
  if (newLevelIndex > currentLevelIndex) {
    player.badges[badgeId] = level.toLowerCase();
    return true;
  }

  return false;
};

// Check and update all badges for a player
export const updatePlayerBadges = (player) => {
  const newBadges = [];
  // Never mutate a badges object shared with previous state snapshots
  player.badges = { ...(player.badges || {}) };
  // Career totals once per player, not once per badge (24× fewer passes
  // over every season's stats on each matchday)
  const careerStats = getPlayerCareerStats(player);

  for (const badgeId of BADGE_IDS) {
    // Highest level whose requirements are all met (same test as
    // calculateBadgeProgress, without building the progress report: this
    // runs for every player of every team that played, each matchday)
    const level = highestCompletedLevel(BADGE_DEFINITIONS[badgeId], careerStats);
    if (level && awardBadge(player, badgeId, level)) {
      newBadges.push({ badgeId, level, badge: BADGE_DEFINITIONS[badgeId] });
    }
  }

  return newBadges;
};

const BADGE_IDS = Object.keys(BADGE_DEFINITIONS);
const LEVELS_DESC = ["diamond", "gold", "silver", "bronze"];
function highestCompletedLevel(badge, stats) {
  for (const level of LEVELS_DESC) {
    const req = badge.requirements[level];
    let met = true;
    for (const stat in req) {
      if ((stats[stat] || 0) < req[stat]) {
        met = false;
        break;
      }
    }
    if (met) return level;
  }
  return null;
}

const LEVEL_POWER = { bronze: 1, silver: 2, gold: 3, diamond: 4 };

/** Badge tiers, lowest first. */
export const BADGE_TIERS = ["bronze", "silver", "gold", "diamond"];

/**
 * A stored badge level as "bronze" | "silver" | "gold" | "diamond" (or null).
 * Accepts any case ("Silver"), a tier number (1–4) or { level } — created
 * players and old saves are not all spelled the same.
 */
export function normalizeBadgeLevel(v) {
  if (v == null || v === false) return null;
  if (typeof v === "object") return normalizeBadgeLevel(v.level ?? v.id ?? null);
  if (typeof v === "number") return BADGE_TIERS[Math.round(v) - 1] || null;
  const s = String(v).trim().toLowerCase();
  if (BADGE_TIERS.includes(s)) return s;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? BADGE_TIERS[Math.round(n) - 1] || null : null;
}

/**
 * The tier whose objectives the badge detail shows: the first one ABOVE the
 * badge's stored level (a created player can start at silver with no stats
 * behind it — the next goal is then gold, not bronze). Tiers above it whose
 * requirements are already met are skipped (they are awarded at the next
 * matchday). null when there is nothing left — the badge is at max level.
 * @param currentLevel the stored level (any spelling normalizeBadgeLevel takes)
 * @param progress calculateBadgeProgress(...) for the badge (may be null)
 */
export function nextBadgeTier(currentLevel, progress) {
  const cur = normalizeBadgeLevel(currentLevel);
  const from = cur ? BADGE_TIERS.indexOf(cur) + 1 : 0;
  for (let i = from; i < BADGE_TIERS.length; i++) {
    if (!progress?.[BADGE_TIERS[i]]?.completed) return BADGE_TIERS[i];
  }
  return null;
}

/** Sum of badge levels (bronze=1 … diamond=4). */
export const getBadgePower = (player) =>
  Object.values(player?.badges || {}).reduce((sum, lvl) => sum + (LEVEL_POWER[normalizeBadgeLevel(lvl)] || 0), 0);

/** Quality bonus a player's badges give in matches (max +2.5). */
export const getBadgeMatchBonus = (player) => Math.min(2.5, getBadgePower(player) * 0.18);

const tierName = (lv) => `${String(lv || "")[0]?.toUpperCase() || ""}${String(lv || "").slice(1)}`;
const andList = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * One mail for every badge the manager's players earned in a match (not one
 * per badge). A single badge keeps the classic "Badge earned" mail; two or
 * more make a digest listing them all. null when there's nothing to tell.
 * `earned`: [{ playerId, playerName, badgeName, level, boost, statBoost }]
 */
export function badgeDigestMail(earned) {
  const list = (earned || []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) {
    const e = list[0];
    return {
      subject: `Badge earned: ${e.playerName}`,
      body: `${e.playerName} has earned the ${tierName(e.level)} ${e.badgeName} badge (+${e.boost} ${e.statBoost}).`,
      type: "totw",
      playerId: e.playerId,
      data: { kind: "badge", playerId: e.playerId, name: e.playerName, badgeName: e.badgeName, level: e.level, boost: e.boost, statBoost: e.statBoost },
    };
  }
  const players = [...new Set(list.map((e) => e.playerName))];
  const who = players.length <= 3 ? andList(players) : `${players.slice(0, 2).join(", ")} and ${players.length - 2} more`;
  return {
    subject: `${list.length} badges earned: ${who}`,
    body: list.map((e) => `${e.playerName}: ${tierName(e.level)} ${e.badgeName} (+${e.boost} ${e.statBoost})`).join("\n"),
    type: "totw",
    data: {
      kind: "badgeDigest",
      badges: list.map((e) => ({ playerId: e.playerId, name: e.playerName, badgeName: e.badgeName, level: e.level, boost: e.boost, statBoost: e.statBoost })),
    },
  };
}
