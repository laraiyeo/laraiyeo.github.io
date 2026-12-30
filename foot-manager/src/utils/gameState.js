// Game data models and initial state

import {
  FACILITY_DEFS,
  STAFF_ROLES,
  SPONSOR_TYPES,
  createDefaultFacilities,
  getFacilityUpgradeCost,
  getFacilityLevel,
  generateStaffMarket,
  generateSponsorOffer,
  computeWeeklyIncome,
  computeWeeklyCosts,

  getCompetitionForPosition,
  getCompetitionPrize,
  createDefaultStadium,
  getStandUpgradeCost,
  getStandSeats,
  getStadiumCapacity,
  STADIUM_STANDS,
  SEAT_TIERS,
  ROOF_OPTIONS,
  FLOODLIGHT_OPTIONS,
  PITCH_OPTIONS,
} from "./clubSystems";
import { runAcademyIntake, intakeContext, intakeMode, ACADEMY_LEAVE_AGE, growAcademyStats, withAcademyIdentity, academyCountry } from "./academy";
import { leagueYouthIntake, worldYouthOf, withClubYouth, careerTakenIds } from "./aiYouth";
import { pushOvrHistory, setAutoGraduate, autoGraduateWeek, noteGraduateLeavers } from "./academyInsights";
import { rollClubEvent, resolveClubEvent } from "./randomEvents";
import { finalizeMatchday, simulateRestOfWeek } from "../engine/matchdayFinalizer";
import { applyWeeklyTraining, defaultTraining } from "./training";
import { weeklyRestDays } from "./fitness";
import { recoveryRooms } from "./groundBuilder";
import { generateSeasonObjectives } from "./objectives";
import { diff, difficultyId, difficultyIncome } from "./difficulty";
import { closeSeason, seasonEndPlayers, fairWeeklyWage } from "./seasonClose";
import { applyNewYear } from "./aging";
import { withoutFreeAgent } from "./retirement";
import { defaultTicketing } from "./ticketing";
import { progressCup } from "./cup";
import { progressPlayoffs, seasonQualificationText } from "./playoffs";
import { progressEurope, applyEuroSquads } from "./europeFlow";
import { checkJobSecurity, appealBoard, takeJob, ensureSackedOffers, departureLine, ensureBoardPatience } from "./jobSecurity";
import { weeklyDynamics, playerTalk, applyPressConference, fanSentiment } from "./dynamics";
import { clubActions, isClubAction, clubReducer, clubHooks, pay, relativityHooks } from "./clubReducer";
import { insolvencyHooks } from "./insolvency";
import { buildWorld, extendWorld, advanceWorld, planRollover, applyRollover, generatedSquadRows, squadRating, tierDestinations, findTierForTeams, leagueRules } from "./world";
import { LEAGUE_RULES } from "../data/leagueRules";
import { seasonFormat } from "./leagueFormat";
import { activeEdition, setActiveEdition, editionOf } from "./edition";
import { switchLeague } from "./foreignJob";
import { withWorldMarket, worldRatingUpdates, compactWorldMoves } from "./worldMarket";
import { fictionalizeTeamRow, fictionalizeTeamRows, fictionalizePlayerRow, hashStr, isRealDataCode } from "./fictional";
import { applyRealNames, removeRealNames } from "./realNames";
import { getSeasonLength, pendingReplies } from "./weekFlow";
import { scheduleFriendly, cancelFriendly, finalizeFriendly, isFriendlyResult, settleFriendlies } from "./friendlies";
import { ensureSchedule } from "./schedule";
import { syncCareerResults, snapshotSeason, ensureCareerResults } from "./headToHead";
import { isLoanAction, loanReducer, endLoans, loansOutWeek } from "./loans";
import { isSaleAction, saleReducer, salesWeek, noteJoiners, requestListings } from "./sales";
import { isScoutAction, scoutReducer, scoutWeek } from "./scoutMissions";
import { withMailSettings } from "./mailSettings";
import { withDraws } from "./draws";
import { staffRating } from "./staffRelativity";
import { academyIntakeData, trainingData, seasonReviewData, playerSnap, teamSnap } from "./mailReport";
import { doubleRoundRobin, seeded, seededShuffle } from "./sim";
import { addCompStats, matchIndex, matchOpponent, withWorldHistory } from "./careerStats";
import { withFormerClubGames } from "./cupSim";
import { worldTeamHistory } from "./worldSim";
import { updatePlayerBadges } from "./badgeSystem";
import { isBuiltSquadPlayer, prepareSquadForTeam, applySquadToWorld, newClubReputation } from "./customSquad";
import { applyClubLook, setKitAutoNew } from "./kits";
import { tournamentReducer, tournamentHooks } from "./tournaments";
import { isTournamentAction } from "./tournamentMode";
import { isNeutral } from "./venues";

// Only these stat types are read back from a player's per-match game log.
// High-volume types (every pass, dribble, sprint…) are still counted in the
// season aggregates but not logged individually — logging them made a single
// season's save ~40 MB, far beyond AsyncStorage/localStorage limits.
export const GAME_LOG_TYPES = new Set([
  "goal",
  "assist",
  "save",
  "yellow_card",
  "red_card",
  "minutes_played",
  "match_rating",
  "successful_tackle",
  "interception",
  "appearance",
  "substitute_appearance",
  "substitution_off",
  "clean_sheet",
  "goals_conceded",
  "captain_game",
]);

/** Strip non-logged entries from an existing save (migration for old saves). */
export const compactTeamsStats = (teams) =>
  (teams || []).map((t) => ({
    ...t,
    players: (t.players || []).map((p) => {
      if (!p.statistics) return p;
      const stats = {};
      let changed = false;
      for (const [season, st] of Object.entries(p.statistics)) {
        if (st?.matches?.length) {
          // Older saves also carried the implied season / playerId on every entry
          const slim = st.matches.some((e) => e && (e.season !== undefined || e.playerId !== undefined));
          const kept = st.matches
            .filter((e) => GAME_LOG_TYPES.has(e.statType))
            .map((e) => (slim ? (({ season: _s, playerId: _p, ...rest }) => rest)(e) : e));
          if (slim || kept.length !== st.matches.length) changed = true;
          stats[season] = { ...st, matches: kept };
        } else stats[season] = st;
      }
      return changed ? { ...p, statistics: stats } : p;
    }),
  }));

/**
 * The player actually being signed. The transfer/loan market builds its own
 * copies straight from the database (no season stats, awards, badges, team
 * history, aging or training growth), so a signing must start from the live
 * player at the selling club and take only the agreed terms from the deal —
 * otherwise everything he did before joining is wiped. Falls back to the deal
 * copy for players who aren't at a simulated club.
 *   terms:     take wage/contract (and value unless keepValue) from the deal
 */
export function liveSigning(state, dealPlayer, { keepValue = false, terms = true } = {}) {
  if (!dealPlayer || dealPlayer.id == null) return dealPlayer;
  const id = String(dealPlayer.id);
  let live = null;
  let owner = null;
  for (const t of state?.teams || []) {
    if (t.id === state.playerTeam) continue;
    const p = (t.players || []).find((x) => String(x.id) === id);
    if (p) {
      live = p;
      owner = t;
      break;
    }
  }
  // A club of another league: his record there as the player screen showed
  // it — his simulated league seasons (careerStats.withWorldHistory), his cup
  // and European games and this season's game log (cupSim.withFormerClubGames)
  // and his clubs from the world's moves (worldSim.worldTeamHistory)
  if (!live) {
    const th = worldTeamHistory(state, dealPlayer);
    const withClubs = th ? { ...dealPlayer, teamHistory: th } : dealPlayer;
    return withFormerClubGames(state, withWorldHistory(state, withClubs, dealPlayer.teamId));
  }
  const signed = {
    ...live,
    ...(terms
      ? {
          wage: dealPlayer.wage ?? live.wage,
          contract: dealPlayer.contract ?? live.contract,
          value: keepValue ? live.value : (dealPlayer.value ?? live.value),
        }
      : {}),
    ...(dealPlayer.isLoan ? { isLoan: true } : {}),
    teamId: owner.id,
    teamName: owner.name || owner.displayName || live.teamName || dealPlayer.teamName,
    teamColor: owner.teamColor || live.teamColor || dealPlayer.teamColor || "",
    teamLogoUrl: owner.teamLogoUrl || live.teamLogoUrl || dealPlayer.teamLogoUrl || "",
  };
  // A European / cup guest squad is a stand-in for a world club too
  return owner.guest ? withFormerClubGames(state, withWorldHistory(state, signed, owner.id)) : signed;
}

const ordinalSuffix = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
};

// Player attributes
export const createPlayer = (overrides = {}) => ({
  id: Math.random().toString(36).substr(2, 9),
  name: "",
  position: "GK", // GK, DEF, MID, FWD
  age: 18,
  overall: 50,
  pace: 50,
  shooting: 50,
  passing: 50,
  defending: 50,
  dribbling: 50,
  physical: 50,
  value: 100000,
  wage: 5000,
  contract: 1, // years remaining
  morale: 75,
  fitness: 100,
  suspended: 0, // Games remaining in suspension (0 = not suspended)
  suspensionAge: 0, // Games ago when the suspension was issued (0 = this game, 1 = last game, etc.)
  injured: 0, // Games remaining injured (0 = not injured) - for future injury system
  yellowCardAccumulation: 0, // Yellow cards across multiple games (reset periodically)
  teamHistory: [], // Array of { teamId, teamName, startSeason, startWeek, endSeason?, endWeek? }
  ...overrides,
});

// Team structure
export const createTeam = (overrides = {}) => ({
  id: Math.random().toString(36).substr(2, 9),
  name: "",
  displayName: "", // API display name (e.g. "Arsenal")
  shortName: "", // API short name (e.g. "ARS")
  symbolicName: "", // API symbolic name
  teamColor: "", // Primary color hex
  teamAwayColor: "", // Away color hex
  teamLogoUrl: "", // Logo image URL
  players: [],
  formation: "4-4-2",
  budget: 10000000,
  reputation: 50,
  // Tactics settings
  autoSub: true,
  intensity: 50, // 0-100, affects stamina drain
  mentality: "neutral", // 'offensive', 'neutral', 'defensive'
  captain: null,
  penaltyTaker: null,
  // Lineup settings
  savedLineup: null, // {formation, starting11: [playerId], substitutes: [playerId]}
  cornerTaker: null,
  freeKickTaker: null,
  ...overrides,
});

// Match structure
export const createMatch = (overrides = {}) => ({
  id: Math.random().toString(36).substr(2, 9),
  homeTeam: null,
  awayTeam: null,
  homeScore: 0,
  awayScore: 0,
  played: false,
  week: 1,
  season: 1,
  events: [],
  ...overrides,
});

// Convert a database player row into the game's internal player format
export const convertDbPlayerToGamePlayer = (dbPlayer) => {
  return createPlayer({
    id: String(dbPlayer.player_id),
    name: dbPlayer.short_name || dbPlayer.long_name || "Unknown",
    fullName: dbPlayer.long_name || "",
    position: dbPlayer.position || "MID", // Already mapped in buildDatabase.js: GK, DEF, MID, FWD
    originalPositions: dbPlayer.original_positions || "",
    age: dbPlayer.age || 25,
    overall: dbPlayer.overall || 50,
    potential: dbPlayer.potential || dbPlayer.overall || 50,
    pace: dbPlayer.pace || 50,
    shooting: dbPlayer.shooting || 50,
    passing: dbPlayer.passing || 50,
    defending: dbPlayer.defending || 50,
    dribbling: dbPlayer.dribbling || 50,
    physical: dbPlayer.physic || 50,
    value: dbPlayer.value_eur || 100000,
    wage: dbPlayer.wage_eur || 5000,
    contract: 1 + Math.floor(Math.random() * 4),
    nationality: dbPlayer.nationality || "",
    preferredFoot: dbPlayer.preferred_foot || "Right",
    heightCm: dbPlayer.height_cm || 180,
    weightKg: dbPlayer.weight_kg || 75,
    skillMoves: dbPlayer.skill_moves || 2,
    weakFoot: dbPlayer.weak_foot || 3,
    internationalReputation: dbPlayer.international_reputation || 1,
    workRate: dbPlayer.work_rate || "",
    playerFaceUrl: dbPlayer.player_face_url || "",
    playerTags: dbPlayer.player_tags || "",
    playerTraits: dbPlayer.player_traits || "",
    positionRatings: (() => {
      try {
        return dbPlayer.position_ratings
          ? JSON.parse(dbPlayer.position_ratings)
          : {};
      } catch {
        return {};
      }
    })(),
    jerseyNumber: dbPlayer.jersey_number || 0,
    teamId: dbPlayer.team_id,
    teamName: dbPlayer.team_name || "",
    leagueId: dbPlayer.league_id,
    leagueName: dbPlayer.league_name || "",
    // Detailed sub-attributes for richer displays
    detailedAttrs: {
      attacking_crossing: dbPlayer.attacking_crossing || 0,
      attacking_finishing: dbPlayer.attacking_finishing || 0,
      attacking_heading_accuracy: dbPlayer.attacking_heading_accuracy || 0,
      attacking_short_passing: dbPlayer.attacking_short_passing || 0,
      attacking_volleys: dbPlayer.attacking_volleys || 0,
      skill_dribbling: dbPlayer.skill_dribbling || 0,
      skill_curve: dbPlayer.skill_curve || 0,
      skill_fk_accuracy: dbPlayer.skill_fk_accuracy || 0,
      skill_long_passing: dbPlayer.skill_long_passing || 0,
      skill_ball_control: dbPlayer.skill_ball_control || 0,
      movement_acceleration: dbPlayer.movement_acceleration || 0,
      movement_sprint_speed: dbPlayer.movement_sprint_speed || 0,
      movement_agility: dbPlayer.movement_agility || 0,
      movement_reactions: dbPlayer.movement_reactions || 0,
      movement_balance: dbPlayer.movement_balance || 0,
      power_shot_power: dbPlayer.power_shot_power || 0,
      power_jumping: dbPlayer.power_jumping || 0,
      power_stamina: dbPlayer.power_stamina || 0,
      power_strength: dbPlayer.power_strength || 0,
      power_long_shots: dbPlayer.power_long_shots || 0,
      mentality_aggression: dbPlayer.mentality_aggression || 0,
      mentality_interceptions: dbPlayer.mentality_interceptions || 0,
      mentality_positioning: dbPlayer.mentality_positioning || 0,
      mentality_vision: dbPlayer.mentality_vision || 0,
      mentality_penalties: dbPlayer.mentality_penalties || 0,
      mentality_composure: dbPlayer.mentality_composure || 0,
      defending_marking_awareness: dbPlayer.defending_marking_awareness || 0,
      defending_standing_tackle: dbPlayer.defending_standing_tackle || 0,
      defending_sliding_tackle: dbPlayer.defending_sliding_tackle || 0,
      goalkeeping_diving: dbPlayer.goalkeeping_diving || 0,
      goalkeeping_handling: dbPlayer.goalkeeping_handling || 0,
      goalkeeping_kicking: dbPlayer.goalkeeping_kicking || 0,
      goalkeeping_positioning: dbPlayer.goalkeeping_positioning || 0,
      goalkeeping_reflexes: dbPlayer.goalkeeping_reflexes || 0,
    },
    teamHistory: [
      {
        teamId: String(dbPlayer.team_id),
        teamName: dbPlayer.team_name || "Unknown",
        startSeason: 1,
        startWeek: 1,
      },
    ],
  });
};

/** Full team for a club joining the manager's league (promotion/relegation). */
/**
 * The league's AI clubs sign players from the rest of the world
 * (worldMarket.leagueWorldBids; GameContext read their full records):
 * payload { season, week, signings: [{ teamId, row, from, fee }] }. Once a
 * week at most; a player already in the league is skipped.
 */
export function aiWorldSignings(state, { season, week, signings = [] } = {}) {
  const stamp = `${season}|${week}`;
  if (season !== state.currentSeason || week !== state.currentWeek || state.aiWorldWeek === stamp) return state;
  const realNames = state.realNames !== false;
  const inLeague = new Set();
  for (const t of state.teams || []) for (const p of t.players || []) inLeague.add(String(p.id));
  let teams = state.teams;
  const history = [];
  for (const s of signings) {
    const row = s?.row;
    const pid = row ? String(row.player_id) : null;
    if (!pid || inLeague.has(pid)) continue;
    const team = teams.find((t) => String(t.id) === String(s.teamId));
    if (!team || String(team.id) === String(state.playerTeam) || (team.budget || 0) < s.fee) continue;
    const wt = state.world?.teams?.[String(s.from)];
    const fromName = wt?.name || row.team_name || "";
    const named = realNames ? row : fictionalizePlayerRow(row, { [String(row.team_id)]: fromName });
    const pl = convertDbPlayerToGamePlayer({ ...named, team_name: fromName });
    // (his record so far comes with him: the world's seasons at his old club,
    // and any spell he had in this league before — careerStats.withWorldHistory)
    const joined = withWorldHistory(state, {
      ...pl,
      teamId: team.id,
      teamName: team.name,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      lastTransferSeason: season,
      contract: 2 + (Number(pid) % 3),
      teamHistory: [
        { teamId: String(s.from), teamName: fromName, teamColor: wt?.color || "", teamLogoUrl: realNames ? wt?.logo || "" : "", startSeason: 1, startWeek: 1, endSeason: season, endWeek: week },
        { teamId: team.id, teamName: team.name, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", startSeason: season, startWeek: week },
      ],
    }, s.from);
    inLeague.add(pid);
    teams = teams.map((t) => (t.id === team.id ? { ...t, players: [...(t.players || []), joined], budget: (t.budget || 0) - s.fee } : t));
    history.push({ type: "AI", playerName: joined.name, playerId: pid, fromTeam: fromName, fromTeamId: String(s.from), fromTeamColor: wt?.color || "", toTeam: team.name, toTeamId: team.id, amount: s.fee, season, week, world: true, position: joined.position, overall: joined.overall, age: joined.age });
  }
  return { ...state, teams, aiWorldWeek: stamp, transferHistory: history.length ? [...(state.transferHistory || []), ...history] : state.transferHistory };
}

export function buildIncomingTeam(c, playerRows, realNames, meta = {}) {
  const row = {
    team_id: c.dbId ?? c.id,
    team_name: c.name,
    display_name: c.name,
    short_name: c.short,
    team_color: c.color,
    team_away_color: c.away,
    team_logo_url: c.logo,
    avg_overall: (c.rating || 63.5) - 1.5,
    generated: c.generated,
    nationality: c.nationality,
    league_id: meta.key,
    league_name: meta.name,
  };
  let rows = playerRows.filter((p) => String(p.team_id) === String(c.id));
  if (!rows.length) rows = generatedSquadRows(row, c.nationality);
  else if (!realNames) rows = rows.map((p) => fictionalizePlayerRow(p, { [String(c.id)]: c.name }));
  const players = rows.map((p) => {
    const pl = convertDbPlayerToGamePlayer({ ...p, team_name: c.name });
    pl.teamId = c.id;
    pl.teamHistory = [{ ...pl.teamHistory[0], teamId: c.id, teamName: c.name, teamColor: c.color, teamLogoUrl: c.logo }];
    return pl;
  });
  return createTeam({
    id: String(c.id),
    name: c.name,
    displayName: c.name,
    shortName: c.short || "",
    teamColor: c.color || "",
    teamAwayColor: c.away || "",
    teamLogoUrl: c.logo || "",
    players,
    budget: Math.max(5000000, Math.round(row.avg_overall * 200000)),
    reputation: Math.min(99, Math.max(30, Math.round(row.avg_overall * 1.1))),
  });
}

// Generate realistic player names
const firstNames = [
  "James",
  "Robert",
  "John",
  "Michael",
  "David",
  "William",
  "Richard",
  "Joseph",
  "Thomas",
  "Christopher",
  "Charles",
  "Daniel",
  "Matthew",
  "Anthony",
  "Mark",
  "Donald",
  "Steven",
  "Paul",
  "Andrew",
  "Joshua",
  "Kenneth",
  "Kevin",
  "Brian",
  "George",
  "Timothy",
  "Ronald",
  "Edward",
  "Jason",
  "Jeffrey",
  "Ryan",
  "Jacob",
];

const lastNames = [
  "Smith",
  "Johnson",
  "Williams",
  "Brown",
  "Jones",
  "Garcia",
  "Miller",
  "Davis",
  "Rodriguez",
  "Martinez",
  "Hernandez",
  "Lopez",
  "Gonzalez",
  "Wilson",
  "Anderson",
  "Thomas",
  "Taylor",
  "Moore",
  "Jackson",
  "Martin",
  "Lee",
  "Perez",
  "Thompson",
  "White",
  "Harris",
  "Sanchez",
  "Clark",
  "Ramirez",
  "Lewis",
  "Robinson",
  "Walker",
];

export const generateRandomName = () => {
  const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
  const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
  return `${firstName} ${lastName}`;
};

// Generate random player based on position
export const generateRandomPlayer = (
  position = "MID",
  overallRange = [50, 80],
) => {
  const age = 18 + Math.floor(Math.random() * 17); // 18-35
  const overall =
    overallRange[0] +
    Math.floor(Math.random() * (overallRange[1] - overallRange[0]));

  let attributes = {
    pace: overall + Math.floor(Math.random() * 21) - 10,
    shooting: overall + Math.floor(Math.random() * 21) - 10,
    passing: overall + Math.floor(Math.random() * 21) - 10,
    defending: overall + Math.floor(Math.random() * 21) - 10,
    dribbling: overall + Math.floor(Math.random() * 21) - 10,
    physical: overall + Math.floor(Math.random() * 21) - 10,
  };

  // Adjust attributes based on position
  switch (position) {
    case "GK":
      attributes = {
        ...attributes,
        shooting: Math.max(20, attributes.shooting - 30),
        defending: Math.min(99, attributes.defending + 20),
        pace: Math.max(30, attributes.pace - 20),
      };
      break;
    case "DEF":
      attributes = {
        ...attributes,
        defending: Math.min(99, attributes.defending + 15),
        physical: Math.min(99, attributes.physical + 10),
        shooting: Math.max(20, attributes.shooting - 20),
      };
      break;
    case "MID":
      attributes = {
        ...attributes,
        passing: Math.min(99, attributes.passing + 15),
        dribbling: Math.min(99, attributes.dribbling + 10),
      };
      break;
    case "FWD":
      attributes = {
        ...attributes,
        shooting: Math.min(99, attributes.shooting + 15),
        pace: Math.min(99, attributes.pace + 10),
        defending: Math.max(20, attributes.defending - 20),
      };
      break;
  }

  // Ensure attributes are within bounds
  Object.keys(attributes).forEach((key) => {
    attributes[key] = Math.max(20, Math.min(99, attributes[key]));
  });

  const value = Math.floor(
    overall * 50000 + age * 10000 + Math.random() * 500000,
  );

  return createPlayer({
    name: generateRandomName(),
    position,
    age,
    overall,
    ...attributes,
    value,
    // Weekly wage on the world's curve for this level (world.js generated
    // squads: value/260). It was 10% of the value a WEEK, so every AI filler
    // and retiree replacement earned a Premier League wage in League One and
    // the league's money (TV, prices, bonuses) ran away season after season.
    wage: fairWeeklyWage(overall, age),
    contract: 1 + Math.floor(Math.random() * 4), // 1-4 years
  });
};

// Generate a complete team
export const generateTeam = (teamName, budget = 10000000) => {
  const players = [
    // Goalkeepers (2)
    generateRandomPlayer("GK", [60, 85]),
    generateRandomPlayer("GK", [50, 70]),

    // Defenders (8)
    ...Array(8)
      .fill()
      .map(() => generateRandomPlayer("DEF", [55, 80])),

    // Midfielders (8)
    ...Array(8)
      .fill()
      .map(() => generateRandomPlayer("MID", [55, 80])),

    // Forwards (6)
    ...Array(6)
      .fill()
      .map(() => generateRandomPlayer("FWD", [55, 80])),
  ];

  return createTeam({
    name: teamName,
    players,
    budget,
    reputation: 50 + Math.floor(Math.random() * 30),
  });
};

// Team names for the league
export const teamNames = [
  "Manchester United",
  "Arsenal",
  "Chelsea",
  "Liverpool",
  "Manchester City",
  "Tottenham",
  "Newcastle",
  "Brighton",
  "West Ham",
  "Aston Villa",
  "Crystal Palace",
  "Fulham",
  "Wolves",
  "Everton",
  "Brentford",
  "Nottingham Forest",
  "Bournemouth",
  "Sheffield United",
  "Burnley",
  "Luton Town",
];

// Initial game state
export const initialGameState = {
  currentSeason: 1,
  currentWeek: 1,
  playerTeam: null,
  teams: [],
  matches: [],
  league: [],
  initialized: false,
  managerTrust: 100, // Manager trust level (0-100)
  trustChange: 0, // Recent trust change for display
  previousRanking: null, // For rank change tracking
  rankingChange: 0, // Recent ranking change for display
  transferHistory: [], // Track all transfer activity
  totw: null, // { week, formation, entries: [{ playerId, teamId, teamName, position, rating, matchId }] }
  mailbox: [], // Array of { id, subject, body, type, read, timestamp, actions?, week, season }
  finances: [], // Array of { id, type, description, amount, balance, week, season, timestamp }
  loanedPlayers: [], // Array of { playerId, playerName, position, overall, listedWeek, listedSeason, offers, active, onLoan?, loanedTo?, ... }
  // ── Club systems ──
  facilities: null, // { stadium: { level }, trainingGround: { level }, ... }
  stadium: null, // { stands, seatTier, roof, floodlights, pitch, colours, pattern }
  staff: {}, // { headCoach: { id, name, rating, wage, contract }, ... }
  staffMarket: [], // Available staff candidates
  sponsors: [], // Signed sponsorship deals
  sponsorOffers: [], // Pending offers to accept
  pendingEvent: null, // Random event awaiting a decision
  eventHistory: [], // Resolved events
  weeklyReport: null, // Last week's income/cost breakdown
  seasonHistory: [], // [{ season, position, points, competition }]
  training: null, // { focus, intensity }
  lastMatchSummary: null,
};

// Game actions
export const gameActions = {
  INITIALIZE_GAME: "INITIALIZE_GAME",
  INITIALIZE_GAME_WITH_DATA: "INITIALIZE_GAME_WITH_DATA",
  SELECT_TEAM: "SELECT_TEAM",
  SIMULATE_MATCH: "SIMULATE_MATCH",
  ADVANCE_WEEK: "ADVANCE_WEEK",
  ADVANCE_SEASON: "ADVANCE_SEASON",
  TRANSFER_PLAYER: "TRANSFER_PLAYER",
  UPDATE_TACTICS: "UPDATE_TACTICS",
  UPDATE_FORMATION: "UPDATE_FORMATION",
  UPDATE_LINEUP: "UPDATE_LINEUP",
  UPDATE_TEAM_BUDGET: "UPDATE_TEAM_BUDGET",
  UPDATE_PLAYER_STATS: "UPDATE_PLAYER_STATS",
  BATCH_UPDATE_PLAYER_STATS: "BATCH_UPDATE_PLAYER_STATS",
  UPDATE_MATCHES_AND_LEAGUE: "UPDATE_MATCHES_AND_LEAGUE",
  UPDATE_TRUST: "UPDATE_TRUST",
  UPDATE_RANKING_CHANGE: "UPDATE_RANKING_CHANGE",
  ADD_SUSPENSION: "ADD_SUSPENSION",
  REDUCE_SUSPENSIONS: "REDUCE_SUSPENSIONS",
  APPLY_INJURIES: "APPLY_INJURIES",
  REDUCE_INJURIES: "REDUCE_INJURIES",
  AGE_PLAYERS: "AGE_PLAYERS",
  UPDATE_STAMINA: "UPDATE_STAMINA",
  BATCH_UPDATE_STAMINA: "BATCH_UPDATE_STAMINA",
  LOAD_GAME: "LOAD_GAME",
  ADD_CUP_MATCHES: "ADD_CUP_MATCHES",
  SET_TOTW: "SET_TOTW",
  ADD_MAIL: "ADD_MAIL",
  MARK_MAIL_READ: "MARK_MAIL_READ",
  MARK_ALL_MAIL_READ: "MARK_ALL_MAIL_READ",
  ANSWER_MAIL: "ANSWER_MAIL",
  ADD_FINANCE: "ADD_FINANCE",
  UPDATE_TEAM_PLAYERS: "UPDATE_TEAM_PLAYERS",
  UPDATE_ALL_TEAMS: "UPDATE_ALL_TEAMS",
  REFRESH_PLAYER_BADGES: "REFRESH_PLAYER_BADGES",
  ADD_TRANSFER_HISTORY: "ADD_TRANSFER_HISTORY",
  ADD_LOAN_LISTING: "ADD_LOAN_LISTING",
  ACCEPT_LOAN_OFFER: "ACCEPT_LOAN_OFFER",
  UPDATE_ACADEMY: "UPDATE_ACADEMY",
  // One prospect's lock (kept through an auto-release intake): { playerId, locked? }
  TOGGLE_ACADEMY_LOCK: "TOGGLE_ACADEMY_LOCK",
  SET_ACADEMY_SETTINGS: "SET_ACADEMY_SETTINGS",
  // One prospect's auto-graduate (promoted the week he's old enough): { playerId, on? }
  SET_ACADEMY_AUTO_GRADUATE: "SET_ACADEMY_AUTO_GRADUATE",
  UPDATE_CLUB_LOOK: "UPDATE_CLUB_LOOK",
  // New kits every season (kits.js): { slot: "home" | "away" | "keeper" | "all", on? }
  SET_KIT_AUTO_NEW: "SET_KIT_AUTO_NEW",
  // ── Club systems ──
  UPGRADE_FACILITY: "UPGRADE_FACILITY",
  UPGRADE_STAND: "UPGRADE_STAND",
  SET_STADIUM_OPTION: "SET_STADIUM_OPTION",
  SET_STADIUM_COSMETIC: "SET_STADIUM_COSMETIC",
  HIRE_STAFF: "HIRE_STAFF",
  FIRE_STAFF: "FIRE_STAFF",
  REFRESH_STAFF_MARKET: "REFRESH_STAFF_MARKET",
  SIGN_SPONSOR: "SIGN_SPONSOR",
  REFRESH_SPONSOR_OFFERS: "REFRESH_SPONSOR_OFFERS",
  SET_PENDING_EVENT: "SET_PENDING_EVENT",
  RESOLVE_EVENT: "RESOLVE_EVENT",
  CLEAR_EVENT_OUTCOME: "CLEAR_EVENT_OUTCOME",
  APPLY_WEEKLY_FINANCES: "APPLY_WEEKLY_FINANCES",
  RECORD_SEASON_HISTORY: "RECORD_SEASON_HISTORY",
  FINALIZE_MATCHDAY: "FINALIZE_MATCHDAY",
  SET_TRAINING: "SET_TRAINING",
  SWAP_OBJECTIVE: "SWAP_OBJECTIVE",
  SET_TICKETING: "SET_TICKETING",
  PLAYER_TALK: "PLAYER_TALK",
  PRESS_CONFERENCE: "PRESS_CONFERENCE",
  DISMISS_TALK: "DISMISS_TALK",
  TAKE_JOB: "TAKE_JOB",
  APPEAL_BOARD: "APPEAL_BOARD",
  REFRESH_JOB_OFFERS: "REFRESH_JOB_OFFERS",
  INIT_WORLD: "INIT_WORLD",
  EXTEND_WORLD: "EXTEND_WORLD",
  SET_WORLD_STARS: "SET_WORLD_STARS",
  SET_EURO_SQUADS: "SET_EURO_SQUADS",
  UT_CAREER_REWARD: "UT_CAREER_REWARD",
  COIN_EXCHANGE: "COIN_EXCHANGE",
  COINS_PAID: "COINS_PAID",
  // Friendlies the manager books (friendlies.js)
  SCHEDULE_FRIENDLY: "SCHEDULE_FRIENDLY",
  CANCEL_FRIENDLY: "CANCEL_FRIENDLY",
  // Licence code entered in Settings: this save switches to real names (realNames.js)
  APPLY_REAL_NAMES: "APPLY_REAL_NAMES",
  // Switched off in Settings: back to look-alike names and generated crests
  REMOVE_REAL_NAMES: "REMOVE_REAL_NAMES",
  // A new deal for one of the manager's players (contracts.js): { playerId, years?, wage? }
  RENEW_CONTRACT: "RENEW_CONTRACT",
  SET_ASSISTANT_CONTRACTS: "SET_ASSISTANT_CONTRACTS",
  AI_WORLD_SIGNINGS: "AI_WORLD_SIGNINGS",
  ...clubActions,
};

// Game reducer (core); `gameReducer` below wraps it with season/week hooks
const coreReducer = (state, action) => {
  switch (action.type) {
    case gameActions.PLAYER_TALK: {
      const { playerId, talkId } = action.payload || {};
      const r = playerTalk(state, playerId, talkId);
      const talked = requestListings(r.state);
      return { ...talked, dynamics: { ...talked.dynamics, lastTalk: { playerId, talkId, reaction: r.reaction, delta: r.delta, at: Date.now() } } };
    }
    case gameActions.APPEAL_BOARD:
      return appealBoard(state);
    case gameActions.REFRESH_JOB_OFFERS:
      return ensureSackedOffers(state);
    case gameActions.TAKE_JOB: {
      const p = action.payload || {};
      // Resigning (Settings → Resign & change club, changeClub.js): only from a job he still has
      if (p.resign && (state.sacked || !state.playerTeam || String(p.teamId) === String(state.playerTeam))) return state;
      const resignLeft = p.resign ? { ...departureLine(state), sacked: false, resigned: true, reason: "resigned" } : null;
      const oldName = p.resign ? (state.teams || []).find((t) => String(t.id) === String(state.playerTeam))?.name : null;
      let base = state;
      let opts = resignLeft ? { left: resignLeft } : {};
      // A club of another league or country: the career moves there mid-season (foreignJob.js)
      const inCareer = (state.teams || []).some((t) => !t.guest && String(t.id) === String(p.teamId));
      if (!inCareer && state.world) {
        const old = (state.teams || []).find((t) => String(t.id) === String(state.playerTeam));
        const left = resignLeft || departureLine(state);
        const { fillSquadGaps } = require("./aiTransfers");
        base = switchLeague(state, p.teamId, p.rows || [], { buildIncomingTeam, generateRandomPlayer, fillSquadGaps });
        if (base === state) return state;
        opts = { old: old ? { id: old.id, name: old.name } : null, handedOver: true, left };
        const meta = base.world?.meta?.[base.world.userLeague] || {};
        const club = base.teams.find((t) => String(t.id) === String(p.teamId));
        base = {
          ...base,
          grading: null,
          mailbox: [
            {
              id: `mail_newleague_${base.currentSeason}_${Date.now()}`,
              subject: `A new league: the ${meta.name || "league"}`,
              body:
                `${club?.name || "Your new club"} are ${(() => {
                  const pos = require("./standings").sortStandings(base.league || []).findIndex((e) => String(e.teamId) === String(p.teamId)) + 1;
                  return pos ? `${pos}${["th", "st", "nd", "rd"][(pos % 100 > 10 && pos % 100 < 14) || pos % 10 > 3 ? 0 : pos % 10]} in the ${meta.name}` : `in the ${meta.name}`;
                })()}${meta.country && meta.country !== (state.world?.meta?.[state.world.userLeague]?.country || "") ? ` (${meta.country})` : ""}. ` +
                "The rest of their league season, their cup run and any European campaign are yours from this week; the numbers so far stay with the players.",
              type: "general",
              read: false,
              week: base.currentWeek,
              season: base.currentSeason,
              timestamp: Date.now(),
            },
            ...(base.mailbox || []),
          ],
        };
      }
      const next = takeJob(base, p.teamId, opts);
      if (next === base) return state;
      const mailbox = p.resign ? [require("./changeClub").resignationMail(state, oldName, next.teams.find((t) => String(t.id) === String(next.playerTeam))?.name || "your new club"), ...(next.mailbox || [])] : next.mailbox;
      return { ...next, mailbox, seasonObjectives: generateSeasonObjectives(next) };
    }
    case gameActions.DISMISS_TALK:
      return state.dynamics ? { ...state, dynamics: { ...state.dynamics, lastTalk: null } } : state;
    case gameActions.PRESS_CONFERENCE: {
      const { matchId, answers, underdog } = action.payload || {};
      const m = state.matches.find((x) => x.id === matchId);
      if (!m) return state;
      const r = applyPressConference(state, m, answers || [], underdog);
      return { ...r.state, dynamics: { ...r.state.dynamics, pressSummary: r.summary } };
    }

    case gameActions.INITIALIZE_GAME: {
      const teams = teamNames.map((name) => generateTeam(name));
      const matches = generateSeasonFixtures(teams);
      return {
        ...initialGameState,
        teams,
        matches,
        league: teams.map((team) => ({
          teamId: team.id,
          name: team.name,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDifference: 0,
          points: 0,
        })),
        initialized: true,
      };
    }

    case gameActions.INITIALIZE_GAME_WITH_DATA: {
      const { selectedLeague, customTeamOverride, worldTeams } = action.payload;
      let { selectedTeam, dbTeams, dbPlayers } = action.payload;
      const difficulty = difficultyId({ difficulty: action.payload.difficulty });
      const realNames = action.payload.realNames !== false;
      const customId = customTeamOverride?.teamId != null ? String(customTeamOverride.teamId) : null;

      // Clubs the database doesn't cover get deterministic generated squads
      dbPlayers = [...dbPlayers];
      dbTeams.forEach((t) => {
        if (t.generated && String(t.team_id) !== customId && !dbPlayers.some((p) => String(p.team_id) === String(t.team_id))) {
          dbPlayers.push(...generatedSquadRows(t, t.nationality));
        }
      });
      // Unlicensed mode: look-alike names, generated crests
      if (!realNames) {
        // "<place> <colour>" club names, unique within the league (fictional.js)
        const isOwn = (t) => String(t.team_id) === customId || t.isCustom;
        const fake = fictionalizeTeamRows(dbTeams.filter((t) => !isOwn(t)), new Set(dbTeams.filter(isOwn).map((t) => t.display_name || t.team_name)));
        const fakeById = new Map(fake.map((t) => [String(t.team_id), t]));
        dbTeams = dbTeams.map((t) => (isOwn(t) ? t : fakeById.get(String(t.team_id)) || fictionalizeTeamRow(t)));
        const names = Object.fromEntries(dbTeams.map((t) => [String(t.team_id), t.display_name || t.team_name]));
        // Generated clubs get look-alike names too; their squads are already
        // made-up names, so only the club name on each player follows.
        const generatedIds = new Set(dbTeams.filter((t) => t.generated).map((t) => String(t.team_id)));
        dbPlayers = dbPlayers.map((p) => {
          const tid = String(p.team_id);
          if (tid === customId) return p;
          if (generatedIds.has(tid)) return { ...p, team_name: names[tid] || p.team_name };
          return fictionalizePlayerRow(p, names);
        });
        if (String(selectedTeam.team_id) !== customId && !selectedTeam.isCustom) selectedTeam = fakeById.get(String(selectedTeam.team_id)) || fictionalizeTeamRow(selectedTeam);
      }

      // Convert database teams into the game's team format
      const realTeams = dbTeams.map((dbTeam) => {
        const teamPlayers = dbPlayers
          .filter((p) => String(p.team_id) === String(dbTeam.team_id))
          .map((dbPlayer) => convertDbPlayerToGamePlayer(dbPlayer));

        return createTeam({
          id: String(dbTeam.team_id), // Use real team_id as the string ID
          name: dbTeam.display_name || dbTeam.team_name,
          displayName: dbTeam.display_name || dbTeam.team_name,
          shortName: dbTeam.short_name || "",
          symbolicName: dbTeam.symbolic_name || "",
          teamColor: dbTeam.team_color || "",
          teamAwayColor: dbTeam.team_away_color || "",
          teamLogoUrl: dbTeam.team_logo_url || "",
          players: teamPlayers,
          budget: Math.max(5000000, Math.round(dbTeam.avg_overall * 200000)),
          reputation: Math.min(
            99,
            Math.max(30, Math.round(dbTeam.avg_overall * 1.1)),
          ),
          isCustom: !!dbTeam.isCustom,
          customIcon: dbTeam.customIcon || null,
        });
      });

      // Custom team: guarantee the replaced club carries the user's squad,
      // colours and logo even if the caller's dbTeams rows were incomplete.
      if (customTeamOverride?.teamId != null) {
        const overrideId = String(customTeamOverride.teamId);
        // Squad-builder players arrive in game shape; older callers send DB rows
        const overridePlayers = (customTeamOverride.players || []).map((p) =>
          isBuiltSquadPlayer(p) ? p : convertDbPlayerToGamePlayer(p),
        );
        const idx = realTeams.findIndex((t) => t.id === overrideId);
        if (idx >= 0 && overridePlayers.length > 0) {
          const base = realTeams[idx];
          realTeams[idx] = {
            ...base,
            name: customTeamOverride.team.display_name || base.name,
            displayName:
              customTeamOverride.team.display_name || base.displayName,
            shortName: customTeamOverride.team.short_name || base.shortName,
            teamColor: customTeamOverride.team.team_color || base.teamColor,
            teamLogoUrl:
              customTeamOverride.team.team_logo_url || base.teamLogoUrl,
            players: overridePlayers,
            isCustom: true,
            customIcon: customTeamOverride.team.customIcon || null,
            // Designed badge & kits (utils/crest.js, utils/kits.js)
            teamAwayColor: customTeamOverride.team.team_away_color || base.teamAwayColor,
            crest: customTeamOverride.team.crest || null,
            kits: customTeamOverride.team.kits || null,
            // A new club starts at the bottom of the league's standing (fans, ground, board follow)
            reputation: newClubReputation(realTeams.filter((_, j) => j !== idx).map((t) => t.reputation)),
          };
          // customSquad.js: the club's id/history on every player, the starting
          // cash, and the picks taken off the clubs they came from
          realTeams[idx].players = prepareSquadForTeam(overridePlayers, realTeams[idx]);
          const startCash = Number(customTeamOverride.team.starting_budget ?? customTeamOverride.startingBudget);
          if (Number.isFinite(startCash) && startCash >= 0) realTeams[idx].budget = startCash;
          realTeams.splice(0, realTeams.length, ...applySquadToWorld(realTeams, overridePlayers, { customTeamId: overrideId, makePlayer: generateRandomPlayer }));
        }
      }

      // Clubs a custom squad was picked from (the picks never reach them from
      // LeagueSelect) keep a playable squad: two keepers, a minimum per line
      if (customTeamOverride?.teamId != null) {
        const { fillSquadGaps } = require("./aiTransfers");
        const ownId = String(customTeamOverride.teamId);
        realTeams.splice(0, realTeams.length, ...realTeams.map((t) => (t.id === ownId ? t : fillSquadGaps(t, { makePlayer: generateRandomPlayer, season: 1 }))));
      }

      // Backfill teamHistory entries with team color and logo URL
      realTeams.forEach((t) => {
        t.players.forEach((p) => {
          if (p.teamHistory && p.teamHistory.length > 0) {
            p.teamHistory[0].teamColor = t.teamColor || "";
            p.teamHistory[0].teamLogoUrl = t.teamLogoUrl || "";
          }
        });
      });

      // Generate academy players for the user's team at game start
      const selectedTeamId = String(selectedTeam.team_id);
      // First intake: its size depends on the club (academy.js); Lv 1 academy, no Head of Youth yet
      const startRep = realTeams.find((t) => t.id === selectedTeamId)?.reputation ?? 60;
      const { newPlayers: academyPlayers } = runAcademyIntake([], {
        nationality: selectedLeague?.country || selectedLeague?.nation || "",
        ctx: { level: 1, reputation: startRep, youthBudget: startRep >= 70 ? 1 : 0, youthCoachRating: 0, potShift: diff({ difficulty }, "academyPot") },
        team: { id: selectedTeamId, name: selectedTeam.display_name || selectedTeam.team_name },
        season: 1,
      });
      const teamsWithAcademy = realTeams.map((t) =>
        // (the starting budget follows the difficulty; a custom team's was chosen by the manager)
        t.id === selectedTeamId ? { ...t, academyPlayers, ...(customId ? null : { budget: Math.round(t.budget * diff({ difficulty }, "budget")) }) } : t,
      );

      const firstRules = LEAGUE_RULES[String(selectedLeague?.league_id ?? "")] || null;
      const realMatches = generateSeasonFixtures(teamsWithAcademy, `1|${selectedLeague?.league_id ?? ""}`, firstRules);

      // Welcome mail about academy players
      const academyNames = academyPlayers
        .map((p) => `${p.name} (${p.position})`)
        .join(", ");
      const welcomeMailbox = [
        {
          id: `mail_academy_init_${Date.now()}`,
          subject: `Youth Academy Report - Season 1`,
          body: `Welcome, Manager! Your youth academy has been set up with ${academyPlayers.length} young prospects: ${academyNames}. Visit the Academy screen to review their potential and develop them for the senior squad.`,
          type: "academy",
          data: academyIntakeData(academyPlayers, 1),
          read: false,
          week: 1,
          season: 1,
          timestamp: Date.now(),
        },
      ];

      const newCareer = {
        ...initialGameState,
        ticketing: defaultTicketing(),
        teams: teamsWithAcademy,
        matches: realMatches,
        league: teamsWithAcademy.map((team) => ({
          teamId: team.id,
          name: team.name,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDifference: 0,
          points: 0,
        })),
        playerTeam: String(selectedTeam.team_id),
        managerTrust: 65,
        trustChange: 0,
        initialized: true,
        mailbox: welcomeMailbox,
        facilities: createDefaultFacilities(),
        stadium: createDefaultStadium(),
        training: defaultTraining(),
        staff: {},
        staffMarket: generateStaffMarket(6, 0),
        sponsors: [],
        sponsorOffers: [],
        pendingEvent: null,
        eventHistory: [],
        weeklyReport: null,
        seasonHistory: [],
        leagueData: {
          leagueId: selectedLeague.league_id,
          leagueApiId: selectedLeague.league_api_id || null,
          leagueName: selectedLeague.league_name,
          leagueShortName: selectedLeague.league_short_name || "",
          leagueColor: selectedLeague.league_color || "",
          leagueLogoUrl: selectedLeague.league_logo_url || "",
          country: selectedLeague.country || "",
          level: selectedLeague.league_level || 1,
          destinations: selectedLeague.destinations || [],
        },
        realNames,
        difficulty,
        ...(action.payload.developer ? { developer: { on: true, edits: 0 } } : null),
        // The database this career is played on (edition.js), and its league's own format
        edition: activeEdition(),
        leagueFormat: seasonFormatOf(firstRules, teamsWithAcademy, 1),
      };
      if (worldTeams?.length) {
        try {
          newCareer.world = buildWorld({
            dbTeams: worldTeams,
            userTeams: teamsWithAcademy,
            userTier: String(selectedLeague.league_id),
            realNames,
            season: 1,
            leagueData: newCareer.leagueData,
          });
        } catch (e) {
          console.warn("World build failed:", e);
        }
      }
      return { ...newCareer, seasonObjectives: generateSeasonObjectives(newCareer) };
    }

    case gameActions.SELECT_TEAM:
      return {
        ...state,
        playerTeam: action.payload.teamId,
        managerTrust: 65, // Base trust when joining a team
        trustChange: 0, // Reset trust change
      };

    case gameActions.SIMULATE_MATCH:
      // This will be implemented in the match simulation logic
      return state;

    case gameActions.ADVANCE_WEEK: {
      // Must-reply mail blocks the week, whichever button tried to advance it
      if (pendingReplies(state).length > 0) return state;
      // A friendly left unplayed is played out quickly, never sim'd as a competitive game
      state = settleFriendlies(state);
      // Bye weeks (odd-sized leagues): settle the round before moving on
      if (
        !action._roundSettled &&
        (state.matches || []).some((m) => m.week === state.currentWeek && !m.played)
      ) {
        const settled = simulateRestOfWeek(state, { gameReducer, gameActions, calculateTrustChange });
        return gameReducer(settled, { ...action, _roundSettled: true });
      }
      // Process AI transfers
      const { processAITransfers } = require("./aiTransfers");
      // Clubs fill gaps and strengthen weak spots (aiTransfers.js); free agents too
      const {
        transfers: aiTransfers,
        updatedTeams: teamsAfterTransfers,
        freeAgents: aiFreeAgents,
        releasedIds: aiReleasedIds = [],
        signedFreeIds: aiSignedFreeIds = [],
        releases: aiReleases = [],
      } = processAITransfers(state.teams, state.currentWeek + 1, state.currentSeason, state.pc ? null : state.playerTeam, { freeAgents: state.freeAgents });
      // Database players let go leave the market's list at their old club (as
      // contracts.js does); a released player signed again is back on it
      const aiRetiredIds =
        aiReleasedIds.length || aiSignedFreeIds.length
          ? (() => {
              const back = new Set(aiSignedFreeIds);
              const gone = aiReleasedIds.filter((id) => /^\d+$/.test(id));
              return [...gone, ...(state.retiredIds || []).filter((id) => !back.has(String(id)))].slice(0, 600);
            })()
          : state.retiredIds;
      let newTransferHistory = [...(state.transferHistory || [])];
      let newMailbox = [...(state.mailbox || [])];
      let newFinances = [...(state.finances || [])];
      // Squad cuts that made room for a signing (the season review lists them)
      aiReleases.forEach((r) =>
        newTransferHistory.push({ type: "AI", released: true, playerName: r.playerName, playerId: r.playerId, position: r.position, overall: r.overall, age: r.age, fromTeam: r.fromTeamName, fromTeamId: r.fromTeamId, toTeam: "Released", toTeamId: null, amount: 0, season: state.currentSeason, week: state.currentWeek + 1 }),
      );
      aiTransfers.forEach((t) => {
        newTransferHistory.push({
          type: "AI",
          playerName: t.playerName,
          playerId: t.playerId,
          fromTeam: t.fromTeamName,
          fromTeamId: t.fromTeamId,
          toTeam: t.toTeamName,
          toTeamId: t.toTeamId,
          amount: t.fee,
          ...(t.free ? { free: true } : {}),
          position: t.position,
          overall: t.overall,
          age: t.age,
          season: state.currentSeason,
          week: state.currentWeek + 1,
        });
        // Notify user if their team is involved
        if (t.fromTeamId === state.playerTeam) {
          newMailbox = [
            {
              id: `mail_sell_${t.playerId}_${Date.now()}`,
              subject: `Player Sold: ${t.playerName}`,
              body: `${t.playerName} (${t.position}, ${t.overall} OVR) has been sold to ${t.toTeamName} for $${(t.fee / 1000000).toFixed(1)}M.`,
              type: "transfer",
              playerId: t.playerId,
              data: {
                kind: "transfer",
                direction: "out",
                playerId: t.playerId,
                player: { id: t.playerId, name: t.playerName, position: t.position, overall: t.overall, age: t.age },
                fee: t.fee,
                from: teamSnap(state.teams.find((x) => x.id === t.fromTeamId)),
                to: teamSnap(state.teams.find((x) => x.id === t.toTeamId)) || { id: t.toTeamId, name: t.toTeamName },
              },
              read: false,
              week: state.currentWeek + 1,
              season: state.currentSeason,
              timestamp: Date.now(),
            },
            ...newMailbox,
          ];
          newFinances = [
            {
              id: `fin_sell_${t.playerId}_${Date.now()}`,
              type: "transfer_out",
              description: `Sold ${t.playerName} to ${t.toTeamName}`,
              amount: t.fee,
              balance: 0, // Will be updated by reducer
              week: state.currentWeek + 1,
              season: state.currentSeason,
              timestamp: Date.now(),
            },
            ...newFinances,
          ];
        }
      });
      // Grow academy players each week. Mail replies that back the youngsters
      // (state.academyBoost) speed growth up: +5% per point, capped at +50%.
      const academyBoost = Math.max(0, Number(state.academyBoost) || 0);
      const academyBoostMult = 1 + Math.min(academyBoost, 10) * 0.05;
      const teamsWithGrownAcademy = teamsAfterTransfers.map((team) => {
        if (team.id !== state.playerTeam) return team;
        const grownPlayers = (team.academyPlayers || []).map((kid) => {
          // Older saves: a specific position, position levels and a country (academy.js)
          const p = withAcademyIdentity(kid, { nationality: academyCountry(state) });
          const potential = p.academyPotential || 70;
          const currentExact = p.exactOverall ?? p.overall;
          const remaining = potential - currentExact;
          if (remaining <= 0.05) return p === kid ? kid : p; // Already at potential

          // Age multiplier: 13-15 = 60%, 16-17 = 100%
          const ageFactor = p.age < 16 ? 0.6 : 1.0;

          // Base decay rate ensures reaching potential by ~age 17
          // ~208 weeks from 13→17, ~156 weeks from 14→17, ~104 from 15→17, ~52 from 16→17
          const yearsLeft = Math.max(1, 18 - (p.age || 16));
          const weeksLeft = yearsLeft * 52;
          const decayRate = (1 / weeksLeft) * 1.8 * ageFactor;

          // Trait influence on speed (work ethic dominant)
          const talentFactor = (p.talent || 2) / 5;
          const workFactor = (p.workEthic || 2) / 5;
          const skillFactor = (p.skills || 2) / 5;
          const traitSpeed =
            workFactor * 0.6 + talentFactor * 0.2 + skillFactor * 0.2;
          const traitMultiplier = 0.6 + traitSpeed * 0.8; // 0.6x to 1.4x

          // Growth = fraction of remaining distance (exponential decay toward potential)
          const growth =
            remaining *
            decayRate *
            traitMultiplier *
            academyBoostMult *
            diff(state, "academy") *
            (0.8 + Math.random() * 0.4);
          const newExact = Math.min(
            potential,
            currentExact + Math.max(0, growth),
          );
          const newOverall = Math.round(newExact);

          // His stats grow with him (fractions kept, leaning to his role: academy.js)
          const updated = growAcademyStats({ ...p, overall: newOverall, exactOverall: newExact }, newExact - currentExact);

          // Record progress every week for smooth chart
          const progress = [...(updated.seasonProgress || [])];
          progress.push({
            season: state.currentSeason,
            week: state.currentWeek,
            overall: newOverall,
          });
          updated.seasonProgress = progress;

          return updated;
        });
        // Graduates promoted before kids had specific positions: the same fix-up
        const players = (team.players || []).map((p) => (p.academyGraduate ? withAcademyIdentity(p, { nationality: academyCountry(state) }) : p));
        return { ...team, academyPlayers: grownPlayers, players };
      });

      // ── Weekly club finances (income − costs) ──
      const playerTeamAfter = teamsWithGrownAcademy.find(
        (t) => t.id === state.playerTeam,
      );
      const leaguePos = require("./standings").standingPosition(state.league, state.playerTeam);
      const income = computeWeeklyIncome({
        team: playerTeamAfter,
        facilities: state.facilities,
        sponsors: state.sponsors,
        staff: state.staff,
        leaguePosition: leaguePos > 0 ? leaguePos : 10,
        // League clubs only: European guest squads aren't part of the TV deal or the table
        totalTeams: (state.league || []).length || (state.teams || []).filter((t) => !t.guest).length || 20,
        // A top flight pays half its merit money by the final place at the season's end
        leagueLevel: state.leagueData?.level || 1,
        stadium: state.stadium,
        leagueTeams: (state.teams || []).filter((t) => !t.guest),
        ticketing: state.ticketing,
        form: Math.max(-1, Math.min(1, recentForm(state) + fanSentiment(state))),
      });
      const costs = computeWeeklyCosts({
        team: playerTeamAfter,
        staff: state.staff,
      });
      const net = income.total + costs.total;
      const newBudget = (playerTeamAfter?.budget || 0) + net;
      const financeEntries = [];
      if (income.total > 0) {
        financeEntries.push({
          id: `fin_income_w${state.currentWeek + 1}_${Date.now()}`,
          type: "income",
          description: `Weekly income (week ${state.currentWeek + 1})`,
          amount: income.total,
          balance: newBudget,
          week: state.currentWeek + 1,
          season: state.currentSeason,
          timestamp: Date.now(),
          // Per-stream split for the Finances screen's usual week (finance.js weeklyFlow)
          breakdown: income.lines.map((l) => ({ label: l.label, amount: l.amount })),
        });
      }
      if (costs.total < 0) {
        financeEntries.push({
          id: `fin_costs_w${state.currentWeek + 1}_${Date.now()}`,
          type: "wage",
          description: `Weekly costs (week ${state.currentWeek + 1})`,
          amount: costs.total,
          balance: newBudget,
          week: state.currentWeek + 1,
          season: state.currentSeason,
          timestamp: Date.now(),
          breakdown: costs.lines.map((l) => ({ label: l.label, amount: l.amount })),
        });
      }

      const teamsWithBudget = teamsWithGrownAcademy.map((t) =>
        t.id === state.playerTeam ? { ...t, budget: newBudget } : t,
      );

      // ── Weekly training: recovery + development ──
      const { teams: teamsWithFinances, report: trainingReport } =
        applyWeeklyTraining(teamsWithBudget, {
          playerTeamId: state.playerTeam,
          training: state.training,
          facilityLevel: getFacilityLevel(state.facilities, "trainingGround"),
          coachRating: staffRating(state, "headCoach"),
          fitnessCoachRating: staffRating(state, "fitnessCoach"),
          medicalLevel: getFacilityLevel(state.facilities, "medicalCentre"),
          rooms: recoveryRooms(state.ground),
          growth: diff(state, "training"), // the career's difficulty (difficulty.js)
          // Days of rest left this week after each club's fixtures (fitness.js)
          restDays: weeklyRestDays(state.matches, state.currentWeek, teamsWithBudget.map((t) => t.id)),
        });
      if (trainingReport.improved.length || trainingReport.injured.length) {
        const parts = [];
        if (trainingReport.improved.length)
          parts.push(
            `Improved this week: ${trainingReport.improved
              .map((p) => `${p.name} (${p.overall})`)
              .join(", ")}.`,
          );
        if (trainingReport.injured.length)
          parts.push(
            `Picked up knocks in training: ${trainingReport.injured
              .map((p) => p.name)
              .join(", ")}.`,
          );
        newMailbox = [
          {
            id: `mail_training_${state.currentSeason}_${state.currentWeek}_${Date.now()}`,
            subject: `Training Report — Week ${state.currentWeek}`,
            body: parts.join(" "),
            type: "training",
            data: trainingData(trainingReport, teamsWithBudget.find((t) => t.id === state.playerTeam)),
            read: false,
            week: state.currentWeek + 1,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
          ...newMailbox,
        ];
      }

      // ── Random event roll ──
      const rolledEvent = state.pendingEvent ? null : rollClubEvent({ ...state, currentWeek: state.currentWeek + 1 });

      return {
        ...state,
        currentWeek: state.currentWeek + 1,
        // The rest of the world plays its week, then trades in the windows (worldMarket.js)
        world: state.world ? withWorldMarket(state, advanceWorld(state.world, state.currentWeek, getSeasonLength(state))) : state.world,
        transferHistory: newTransferHistory,
        ...(aiFreeAgents !== (state.freeAgents || []) && aiTransfers.length + aiReleasedIds.length ? { freeAgents: aiFreeAgents } : {}),
        ...(aiRetiredIds !== state.retiredIds ? { retiredIds: aiRetiredIds } : {}),
        mailbox: newMailbox.slice(0, 200),
        finances: [...financeEntries, ...newFinances].slice(0, 400),
        teams: teamsWithFinances,
        pendingEvent: rolledEvent || state.pendingEvent || null,
        eventOutcome: null,
        // The academy boost fades slowly (~4% a week) until it runs out
        academyBoost: academyBoost * 0.96 < 0.1 ? 0 : Math.round(academyBoost * 0.96 * 1000) / 1000,
        weeklyReport: {
          week: state.currentWeek + 1,
          season: state.currentSeason,
          income,
          costs,
          net,
          balance: newBudget,
        },
      };
    }

    case gameActions.ADVANCE_SEASON: {
      // Objective bonuses + awards gala run on the finished season first,
      // then the board sets objectives for the new one.
      if (!action._closed) {
        const rolled = gameReducer(closeSeason(state), { ...action, _closed: true });
        return { ...rolled, seasonObjectives: generateSeasonObjectives(rolled) };
      }
      // Retirements, contracts, and the yearly aging if this season ended
      // before January (seasonClose.js seasonEndPlayers; players otherwise age
      // in the first week of January, aging.js), then generate the new season.
      // Per-match game logs of the finished season are dropped (aggregates
      // are kept) so saves stay small.
      const rolledPlayers = seasonEndPlayers(state, { makePlayer: generateRandomPlayer });
      const agedTeams = rolledPlayers.teams.map((t) => ({
        ...t,
        // Season charts (academy progress, league position, club funds) are
        // per-season views, so their histories start fresh each year.
        // Academy kids age with everyone else in January (aging.js)
        // ovrHistory: a capped season-end OVR snapshot for the Academy screen's growth line
        academyPlayers: (t.academyPlayers || []).map((p) => ({ ...p, seasonProgress: [], ovrHistory: pushOvrHistory(p.ovrHistory, state.currentSeason, p.overall) })),
        players: t.players.map((p) => {
          // Pre-season: everyone reports back rested
          const rested = { ...p, fitness: 100, fatigue: 0 };
          if (!p.statistics) return rested;
          const stats = {};
          for (const [k, v] of Object.entries(p.statistics)) {
            stats[k] = v && v.matches ? { ...v, matches: [] } : v;
          }
          return { ...rested, statistics: stats };
        }),
      }));
      // ── Promotion / relegation across the football world ──
      let leagueTeams = agedTeams;
      let rollover = null;
      if (state.world) {
        try {
          const plan = planRollover(state);
          // World clubs: next season's strength from their squads (aging, deals; worldMarket.js)
          const ratings = { ...worldRatingUpdates(state), ...Object.fromEntries(agedTeams.map((t) => [String(t.id), squadRating(t)])) };
          const world = compactWorldMoves(applyRollover(plan, ratings), state.currentSeason + 1);
          const nextIds = new Set(plan.lists[plan.newUserLeague]);
          const kept = agedTeams.filter((t) => nextIds.has(String(t.id)));
          // (retired players don't come back with a promoted club's database squad)
          const takenIds = new Set([...kept.flatMap((t) => t.players.map((p) => String(p.id))), ...(rolledPlayers.retiredIds || [])]);
          const incomingRows = (action.payload?.incomingPlayers || []).filter((p) => !takenIds.has(String(p.player_id)));
          const meta = world.meta[plan.newUserLeague] || {};
          // A returning club's database keepers may be at a rival by now: fill the gaps
          const { fillSquadGaps } = require("./aiTransfers");
          // …and its own youngsters from the last few summers (aiYouth.js: the same players the market listed)
          const youthTaken = careerTakenIds(state);
          const added = plan.incoming.map((id) =>
            fillSquadGaps(withClubYouth(buildIncomingTeam(world.teams[id], incomingRows, state.realNames !== false, meta), worldYouthOf(state, id, { taken: youthTaken })), { makePlayer: generateRandomPlayer, season: state.currentSeason + 1 }),
          );
          // The clubs coming in bring their players' records: the seasons the
          // world played out for them (worked out now, while they are still
          // world players) and any spell they had in this league before
          // (careerStats.withWorldHistory, leagueAlumni.js). careerSince: the
          // seasons before it stay the world's (worldSim.squadAt)
          const since = state.currentSeason + 1;
          const joined = added.map((t) => ({ ...t, players: (t.players || []).map((p) => ({ ...withWorldHistory(state, p, t.id), careerSince: since })) }));
          leagueTeams = [...kept, ...joined];
          rollover = { plan, world, meta };
        } catch (e) {
          console.warn("Promotion/relegation failed:", e);
        }
      }
      // Every computer-run club promotes its youth intake (aiYouth.js); the
      // biggest squads let their weakest surplus go
      let youthRun = null;
      try {
        youthRun = leagueYouthIntake({ ...state, freeAgents: rolledPlayers.freeAgents, retiredIds: rolledPlayers.retiredIds }, leagueTeams, { season: state.currentSeason + 1, leagueKey: rollover?.plan.newUserLeague || state.world?.userLeague, level: state.leagueData?.level });
        leagueTeams = youthRun.teams;
      } catch (e) {
        console.warn("AI youth intake failed:", e);
      }
      // Pre-season business (June and July, before the August window the
      // season plays through): the clubs fill gaps and strengthen (aiTransfers.js)
      let preseason = null;
      try {
        const AT = require("./aiTransfers");
        let fa = youthRun?.freeAgents || rolledPlayers.freeAgents || [];
        let ids = youthRun?.retiredIds || rolledPlayers.retiredIds || [];
        const round = { transfers: [], releases: [] };
        for (let pass = 0; pass < 3; pass++) {
          const r = AT.processAITransfers(leagueTeams, 1, state.currentSeason + 1, state.pc ? null : state.playerTeam, { freeAgents: fa, preseason: true });
          leagueTeams = r.updatedTeams;
          fa = r.freeAgents;
          round.transfers.push(...r.transfers);
          round.releases.push(...r.releases);
          if (r.releasedIds.length || r.signedFreeIds.length) {
            const back = new Set(r.signedFreeIds);
            ids = [...r.releasedIds.filter((id) => /^\d+$/.test(id)), ...ids.filter((id) => !back.has(String(id)))].slice(0, 600);
          }
          if (!r.transfers.length) break;
        }
        preseason = { freeAgents: fa, retiredIds: ids, history: AT.aiHistoryEntries(round, state.currentSeason + 1, 1) };
      } catch (e) {
        console.warn("AI pre-season transfers failed:", e);
      }
      const finishedLevel = state.world?.meta?.[state.world.userLeague]?.level || state.leagueData?.level || 1;
      const nextRules = rollover ? leagueRules({ world: rollover.world }, rollover.plan.newUserLeague) : null;
      const newSeasonMatches = generateSeasonFixtures(leagueTeams, `${state.currentSeason + 1}|${rollover?.plan.newUserLeague || state.leagueData?.leagueId || ""}`, nextRules);
      const resetLeague = leagueTeams.map((team) => ({
        teamId: team.id,
        name: team.name,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
      }));

      // ── Season review: final position, competition, prize money ──
      // The one table order (standings.js): goals scored and name break ties,
      // as on the Standings screen and in the world's promotion/relegation
      const finalTable = require("./standings").sortStandings(state.league || []);
      const finalPos =
        finalTable.findIndex((e) => e.teamId === state.playerTeam) + 1;
      const qualifiedFor = getCompetitionForPosition(
        finalPos || finalTable.length,
        finalTable.length || 20,
        state.leagueData?.destinations,
      );
      // Unlicensed saves show the look-alike competition names (competitions.js)
      const zoneComp = qualifiedFor ? { ...qualifiedFor, name: require("./competitions").compDisplayName(qualifiedFor.name, state.realNames) } : qualifiedFor;
      // Next season's actual European place: cup winners and places passed
      // down change it from the table zone (competitions.buildEurope)
      const euroEntry = rollover ? require("./competitions").euroEntryOf(rollover.world, state.playerTeam) : null;
      const competition = euroEntry ? { ...(zoneComp || {}), name: euroEntry.name } : zoneComp;
      // With a simulated Europe the competition pays its own entry fee and
      // results (europeFlow.js); the old flat qualification prize paid twice
      const qualificationPrize = finishedLevel === 1 && !state.world?.europe ? getCompetitionPrize(qualifiedFor, finalPos || 20) : 0;
      // Top flights pay half their merit money the Premier League way: by the
      // final place, now (clubSystems.seasonMeritPayment); the other half was
      // the weekly running "League Merit" line, so a finish earns the same in all
      const merit = finishedLevel === 1 && finalPos > 0 ? require("./clubSystems").seasonMeritPayment(
        (() => {
          const rivals = (state.teams || []).filter((t) => !t.guest && t.id !== state.playerTeam && (state.league || []).some((e) => e.teamId === t.id));
          return rivals.length ? rivals.reduce((sum, t) => sum + (t.players || []).reduce((a, p) => a + (p.wage || 0), 0), 0) / rivals.length : 0;
        })(),
        finalPos,
        finalTable.length || 20,
        getSeasonLength(state),
      ) : null;
      const meritPrize = merit?.amount || 0;
      const userMove = rollover?.plan.userMove || null;
      const moveBonus = userMove === "promoted" ? (rollover.meta.level === 1 ? 25000000 : 6000000) : 0;
      const competitionPrize = qualificationPrize + meritPrize + moveBonus;
      const seasonRecord = {
        season: state.currentSeason,
        // The club the manager finished the season with (ManagerCareerScreen)
        teamId: state.playerTeam,
        teamName: state.teams.find((t) => t.id === state.playerTeam)?.name || null,
        position: finalPos || null,
        points: finalTable.find((e) => e.teamId === state.playerTeam)?.points ?? 0,
        competition: competition?.name || null,
        prize: competitionPrize,
        league: state.leagueData?.leagueName || null,
        level: finishedLevel,
        move: userMove,
        // A league decided by play-offs: first place is only the regular season
        ...(state.world && leagueRules(state, state.world.userLeague).title ? { title: leagueRules(state, state.world.userLeague).title.name, champion: rollover ? String(rollover.plan.champions[state.world.userLeague]) === String(state.playerTeam) : false } : {}),
      };

      // Generate academy players for the user's team
      let newMailbox = [...(rolledPlayers.mailbox || [])]; // incl. retirement mail
      if (youthRun?.mail) newMailbox = [youthRun.mail, ...newMailbox];
      if (rollover) {
        const nm = (id) => rollover.world.teams[id]?.name || id;
        const { plan, meta } = rollover;
        const lines = [];
        if (userMove)
          lines.push(
            userMove === "promoted"
              ? `Congratulations! The club has been promoted to the ${meta.name}. The board has released a ${moveBonus >= 1e6 ? `$${(moveBonus / 1e6).toFixed(0)}M` : ""} promotion bonus.`
              : `The club has been relegated to the ${meta.name}. The board expects an immediate push for promotion.`,
          );
        if (plan.incoming.length) lines.push(`Joining the ${meta.name}: ${plan.incoming.map(nm).join(", ")}.`);
        if (plan.outgoing.length) lines.push(`Leaving: ${plan.outgoing.map(nm).join(", ")}.`);
        if (lines.length)
          newMailbox = [
            {
              id: `mail_prorel_${state.currentSeason}_${Date.now()}`,
              subject: userMove === "promoted" ? "Promoted!" : userMove === "relegated" ? "Relegated" : `${meta.name || "League"} line-up for next season`,
              body: lines.join(" "),
              type: "general",
              data: {
                kind: "leagueMove",
                move: userMove || null,
                league: meta.name || null,
                incoming: plan.incoming.map((id) => ({ id, name: nm(id), color: rollover.world.teams[id]?.color || "", logo: rollover.world.teams[id]?.logo || "" })),
                outgoing: plan.outgoing.map((id) => ({ id, name: nm(id), color: rollover.world.teams[id]?.color || "", logo: rollover.world.teams[id]?.logo || "" })),
              },
              read: false,
              week: 1,
              season: state.currentSeason + 1,
              timestamp: Date.now(),
            },
            ...newMailbox,
          ];
      }
      const teamsWithAcademy = leagueTeams.map((team) => {
        if (team.id !== state.playerTeam) return team;
        // Summer intake (academy.js): size from academy level, club, youth
        // budget and Head of Youth; the manager's keep / auto-release policy
        const intake = runAcademyIntake(team.academyPlayers || [], {
          nationality: academyCountry(state),
          ctx: intakeContext(state, team),
          mode: intakeMode(state),
          team,
          season: state.currentSeason + 1,
        });
        const { newPlayers } = intake;
        if (!newPlayers.length && !intake.released.length && !intake.agedOut.length) return team;
        // Send mail
        const names = newPlayers
          .map((p) => `${p.name} (${p.position})`)
          .join(", ");
        const notes = [];
        if (intake.agedOut.length) notes.push(`Too old for the academy (${ACADEMY_LEAVE_AGE}) and gone: ${intake.agedOut.map((p) => p.name).join(", ")}.`);
        if (intake.released.length) notes.push(`Auto-released (not locked): ${intake.released.length} player${intake.released.length === 1 ? "" : "s"}.`);
        if (intake.turnedAway) notes.push(`The academy is full (${intake.capacity}) — ${intake.turnedAway} more had to be turned away.`);
        newMailbox = [
          {
            id: `mail_academy_${Date.now()}`,
            subject: `New Academy Players - Season ${state.currentSeason + 1}`,
            body: `${newPlayers.length ? `${newPlayers.length} new youth players have joined your academy: ${names}.` : "No new youth players joined your academy this summer."}${notes.length ? ` ${notes.join(" ")}` : ""} Visit the Academy to review and develop them.`,
            type: "academy",
            data: {
              ...academyIntakeData(newPlayers, state.currentSeason + 1),
              intakeMode: intakeMode(state),
              released: intake.released.length,
              agedOut: intake.agedOut.map((p) => p.name),
              turnedAway: intake.turnedAway,
              capacity: intake.capacity,
            },
            read: false,
            week: 1,
            season: state.currentSeason + 1,
            timestamp: Date.now(),
          },
          ...newMailbox,
        ];
        return { ...team, academyPlayers: intake.academyPlayers };
      });

      // Season review mail + prize money
      if (finalPos > 0) {
        newMailbox = [
          {
            id: `mail_season_${state.currentSeason}_${Date.now()}`,
            subject: `Season ${state.currentSeason} Review`,
            body: `You finished ${finalPos}${ordinalSuffix(finalPos)} with ${seasonRecord.points} points.${
              seasonQualificationText(state, { competition, finalPos, userMove, euro: euroEntry })
            }${meritPrize > 0 ? ` League merit payment for finishing ${finalPos}${ordinalSuffix(finalPos)}: $${(meritPrize / 1000000).toFixed(1)}M (each place up the table was worth $${(merit.perPlace / 1000000).toFixed(2)}M).` : ""}${competitionPrize - meritPrize > 0 ? ` ${meritPrize > 0 ? "Other prize" : "Prize"} money: $${((competitionPrize - meritPrize) / 1000000).toFixed(1)}M.` : ""}`,
            type: "general",
            data: (() => {
              const squad = state.teams.find((t) => t.id === state.playerTeam)?.players || [];
              const best = (k) => {
                const p = [...squad].sort((a, b) => (b.statistics?.[state.currentSeason]?.[k] || 0) - (a.statistics?.[state.currentSeason]?.[k] || 0))[0];
                const n = p?.statistics?.[state.currentSeason]?.[k] || 0;
                return n ? { ...playerSnap(p), n } : null;
              };
              return seasonReviewData(seasonRecord, finalTable.find((e) => e.teamId === state.playerTeam), { topScorer: best("goals"), topAssister: best("assists"), mostApps: best("appearances") });
            })(),
            read: false,
            week: 1,
            season: state.currentSeason + 1,
            timestamp: Date.now(),
          },
          ...newMailbox,
        ];
      }

      const teamsWithPrize = teamsWithAcademy.map((t) =>
        t.id === state.playerTeam
          ? { ...t, budget: t.budget + competitionPrize }
          : t,
      );

      const otherPrize = competitionPrize - meritPrize;
      const seasonFinance = [
        ...(otherPrize > 0
          ? [
              {
                id: `fin_prize_s${state.currentSeason}_${Date.now()}`,
                type: "prize",
                description: qualificationPrize > 0 || !moveBonus
                  ? `${(qualificationPrize > 0 && competition?.name) || "League"} prize money (finished ${finalPos}${ordinalSuffix(finalPos)})${moveBonus ? " and promotion bonus" : ""}`
                  : `Promotion bonus (finished ${finalPos}${ordinalSuffix(finalPos)})`,
                amount: otherPrize,
                balance: 0,
                week: 1,
                season: state.currentSeason + 1,
                timestamp: Date.now(),
              },
            ]
          : []),
        // The league's merit payment for the final place (top flights)
        ...(meritPrize > 0
          ? [
              {
                id: `fin_merit_s${state.currentSeason}_${Date.now()}`,
                type: "prize",
                description: `${state.leagueData?.leagueName || "League"} merit payment (finished ${finalPos}${ordinalSuffix(finalPos)})`,
                amount: meritPrize,
                balance: 0,
                week: 1,
                season: state.currentSeason + 1,
                timestamp: Date.now() + 1,
              },
            ]
          : []),
      ];

      return {
        ...state,
        currentSeason: state.currentSeason + 1,
        currentWeek: 1,
        teams: teamsWithPrize,
        matches: newSeasonMatches.map((match) => ({
          ...match,
          season: state.currentSeason + 1,
        })),
        league: resetLeague,
        mailbox: newMailbox,
        finances: [...seasonFinance, ...(state.finances || [])].slice(0, 400),
        seasonHistory: [...(state.seasonHistory || []), seasonRecord].slice(-20),
        pendingEvent: null,
        // Yearly aging bookkeeping and the retirees' regens (aging.js, retirement.js)
        lastAgedYear: rolledPlayers.lastAgedYear,
        agedAt: rolledPlayers.agedAt,
        freeAgents: preseason?.freeAgents || youthRun?.freeAgents || rolledPlayers.freeAgents || [],
        retiredIds: preseason?.retiredIds || youthRun?.retiredIds || rolledPlayers.retiredIds || [],
        ...(preseason?.history?.length ? { transferHistory: [...(state.transferHistory || []), ...preseason.history] } : {}),
        pendingRegens: rolledPlayers.pendingRegens || [],
        leagueFormat: seasonFormatOf(nextRules, leagueTeams, state.currentSeason + 1),
        ...(rollover
          ? {
              world: rollover.world,
              leagueData:
                rollover.plan.newUserLeague === state.world.userLeague
                  ? state.leagueData
                  : {
                      ...state.leagueData,
                      leagueId: rollover.plan.newUserLeague,
                      leagueName: rollover.meta.name,
                      leagueShortName: rollover.meta.short || "",
                      level: rollover.meta.level || 1,
                      leagueLogoUrl: "",
                      destinations: tierDestinations(rollover.plan.newUserLeague, [], leagueTeams.length, rollover.world),
                    },
            }
          : {}),
      };
    }

    case gameActions.UPDATE_TEAM_BUDGET:
      const budgetUpdatedTeams = state.teams.map((team) =>
        team.id === action.payload.teamId
          ? { ...team, budget: team.budget + action.payload.amount }
          : team,
      );
      return {
        ...state,
        teams: budgetUpdatedTeams,
      };

    case gameActions.TRANSFER_PLAYER:
      // This will be implemented in the transfer logic
      return state;

    case gameActions.UPDATE_FORMATION:
      console.log(
        `🎮 GAMESTATE: UPDATE_FORMATION - ${action.payload.formation}`,
      );
      const updatedTeams = state.teams.map((team) =>
        team.id === action.payload.teamId
          ? { ...team, formation: action.payload.formation }
          : team,
      );
      return {
        ...state,
        teams: updatedTeams,
      };

    case gameActions.UPDATE_TACTICS:
      const tacticsUpdatedTeams = state.teams.map((team) =>
        team.id === action.payload.teamId
          ? {
              ...team,
              autoSub: action.payload.autoSub ?? team.autoSub,
              intensity: action.payload.intensity ?? team.intensity,
              mentality: action.payload.mentality ?? team.mentality,
              captain: action.payload.captain ?? team.captain,
              penaltyTaker: action.payload.penaltyTaker ?? team.penaltyTaker,
              cornerTaker: action.payload.cornerTaker ?? team.cornerTaker,
              freeKickTaker: action.payload.freeKickTaker ?? team.freeKickTaker,
              matchTriggers: action.payload.matchTriggers ?? team.matchTriggers,
              customPresets: action.payload.customPresets ?? team.customPresets,
              tactics: action.payload.tactics
                ? { ...(team.tactics || {}), ...action.payload.tactics }
                : team.tactics,
            }
          : team,
      );
      return {
        ...state,
        teams: tacticsUpdatedTeams,
      };

    case gameActions.UPDATE_LINEUP:
      const lineupUpdatedTeams = state.teams.map((team) => {
        if (team.id !== action.payload.teamId) return team;
        const formation = action.payload.formation ?? team.formation;
        // A brand-new shape starts unfamiliar; playing matches builds it up
        let fam = team.tacticFamiliarity || {};
        if (fam[formation] == null && formation !== team.formation) {
          fam = { ...fam, [formation]: 45 };
        }
        return { ...team, savedLineup: action.payload.lineup, formation, tacticFamiliarity: fam };
      });
      return {
        ...state,
        teams: lineupUpdatedTeams,
      };

    case "UPDATE_MATCHES_AND_LEAGUE":
      return {
        ...state,
        matches: action.payload.matches,
        league: action.payload.league,
      };

    case "BUY_PLAYER":
      // The market hands over a lightweight copy built from the database; the
      // signing is the live player (stats, awards, badges, history, growth)
      // with only the agreed terms taken from the deal.
      const buyPlayer = liveSigning(state, action.payload.player, { keepValue: action.payload.fee != null });
      // Close the previous team history entry (if open) before adding the new one
      const closedHistory = (buyPlayer.teamHistory || []).map(
        (entry, idx, arr) =>
          idx === arr.length - 1 && !entry.endSeason
            ? {
                ...entry,
                endSeason: state.currentSeason,
                endWeek: state.currentWeek,
              }
            : entry,
      );
      const buyPlayerWithHistory = {
        ...buyPlayer,
        teamId: state.playerTeam,
        teamHistory: [
          ...closedHistory,
          (() => {
            const buyTeam = state.teams.find((t) => t.id === state.playerTeam);
            return {
              teamId: state.playerTeam,
              teamName: buyTeam?.name || "Unknown",
              teamColor: buyTeam?.teamColor || "",
              teamLogoUrl: buyTeam?.teamLogoUrl || "",
              startSeason: state.currentSeason,
              startWeek: state.currentWeek,
            };
          })(),
        ],
      };
      const buyFee = action.payload.fee ?? buyPlayer.value;
      if (state.teams.find((t) => t.id === state.playerTeam)?.players.some((p) => String(p.id) === String(buyPlayer.id))) return state;
      // The selling club loses him (and is paid); a short squad gets a replacement
      const { sellerAfterSale } = require("./aiTransfers");
      const buyUpdatedTeams = state.teams.map((team) => {
        if (team.id === state.playerTeam) {
          return {
            ...team,
            players: [...team.players, buyPlayerWithHistory],
            // A loan passes its fee; a transfer charges the (agreed) value
            budget: team.budget - buyFee,
          };
        }
        if (team.players?.some((p) => String(p.id) === String(buyPlayer.id))) {
          return sellerAfterSale(team, buyPlayer, buyFee, { makePlayer: generateRandomPlayer, season: state.currentSeason, week: state.currentWeek });
        }
        return team;
      });
      return {
        ...withoutFreeAgent(state, buyPlayer.id), // a signed regen leaves the free-agent pool (retirement.js)
        teams: buyUpdatedTeams,
        transferHistory: [
          ...(state.transferHistory || []),
          {
            type: "IN",
            playerName: buyPlayer.name,
            playerId: buyPlayer.id,
            position: buyPlayer.position,
            overall: buyPlayer.overall,
            age: buyPlayer.age,
            amount: buyFee,
            ...(action.payload.player.isLoan ? { loan: true } : {}),
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
            fromTeam: action.payload.player.teamName || "Unknown",
            fromTeamId: action.payload.player.teamId,
            fromTeamColor: action.payload.player.teamColor || "",
            fromTeamLogoUrl: action.payload.player.teamLogoUrl || "",
            toTeam:
              state.teams.find((t) => t.id === state.playerTeam)?.name ||
              "Unknown",
            toTeamId: state.playerTeam,
          },
        ],
      };

    case "SELL_PLAYER":
      const soldPlayer = state.teams
        .find((t) => t.id === state.playerTeam)
        ?.players.find((p) => p.id === action.payload.playerId);
      if (soldPlayer?.isLoan) return state; // loanees belong to their parent club
      // Close the current team history entry
      const soldPlayerWithHistory = soldPlayer
        ? {
            ...soldPlayer,
            teamHistory: (soldPlayer.teamHistory || []).map(
              (entry, idx, arr) =>
                idx === arr.length - 1 && !entry.endSeason
                  ? {
                      ...entry,
                      endSeason: state.currentSeason,
                      endWeek: state.currentWeek,
                    }
                  : entry,
            ),
          }
        : soldPlayer;
      const sellUpdatedTeams = state.teams.map((team) => {
        if (team.id === state.playerTeam) {
          return {
            ...team,
            players: team.players.filter(
              (p) => p.id !== action.payload.playerId,
            ),
            budget: team.budget + action.payload.salePrice,
          };
        }
        return team;
      });
      return {
        ...state,
        teams: sellUpdatedTeams,
        transferHistory: [
          ...(state.transferHistory || []),
          {
            type: "OUT",
            playerName: soldPlayer?.name || "Unknown",
            playerId: action.payload.playerId,
            position: soldPlayer?.position,
            overall: soldPlayer?.overall,
            age: soldPlayer?.age,
            amount: action.payload.salePrice,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
            fromTeam:
              state.teams.find((t) => t.id === state.playerTeam)?.name ||
              "Unknown",
            fromTeamId: state.playerTeam,
            toTeam: "Free Agent",
            toTeamId: null,
          },
        ],
      };

    case gameActions.UPDATE_PLAYER_STATS:
      const {
        playerId,
        statType,
        week,
        season,
        minute,
        matchId,
        ...additionalData
      } = action.payload;

      const statsUpdatedTeams = state.teams.map((team) => {
        const updatedPlayers = team.players.map((player) => {
          if (player.id === playerId) {
            // Initialize statistics if they don't exist
            if (!player.statistics) {
              player.statistics = {};
            }
            if (!player.statistics[season]) {
              player.statistics[season] = {
                // Basic stats
                goals: 0,
                assists: 0,
                yellowCards: 0,
                redCards: 0,
                // Badge-related detailed stats
                shotsOnTarget: 0,
                totalShots: 0,
                successfulPasses: 0,
                totalPasses: 0,
                tackles: 0,
                interceptions: 0,
                saves: 0,
                cleanSheets: 0,
                goalsAgainst: 0,
                successfulDribbles: 0,
                totalDribbles: 0,
                distanceRun: 0,
                sprints: 0,
                minutesPlayed: 0,
                appearances: 0,
                captainGames: 0,
                wins: 0,
                keyPasses: 0,
                longPasses: 0,
                blockedShots: 0,
                recoveries: 0,
                clearances: 0,
                aerialDuelsWon: 0,
                foulsWon: 0,
                matchRating: 0,
                matchRatingCount: 0,
                penaltySaves: 0,
                skillMoves: 0,
                fullMatches: 0,
                trophies: 0,
                hatTricks: 0,
                substitution_off: 0,
                matches: [],
              };
            }

            // Update season stats
            const seasonStats = { ...player.statistics[season] };

            // Handle all stat types for badge progression
            switch (statType) {
              case "goal":
                seasonStats.goals = (seasonStats.goals || 0) + 1;
                // Every goal is also a shot on target
                seasonStats.shotsOnTarget = (seasonStats.shotsOnTarget || 0) + 1;
                seasonStats.totalShots = (seasonStats.totalShots || 0) + 1;
                break;
              case "assist":
                seasonStats.assists = (seasonStats.assists || 0) + 1;
                break;
              case "yellow_card":
                seasonStats.yellowCards = (seasonStats.yellowCards || 0) + 1;
                break;
              case "red_card":
                seasonStats.redCards = (seasonStats.redCards || 0) + 1;
                break;
              case "shot_on_target":
                seasonStats.shotsOnTarget =
                  (seasonStats.shotsOnTarget || 0) + 1;
                seasonStats.totalShots = (seasonStats.totalShots || 0) + 1;
                break;
              case "shot_off_target":
                seasonStats.totalShots = (seasonStats.totalShots || 0) + 1;
                break;
              case "successful_pass":
                seasonStats.successfulPasses =
                  (seasonStats.successfulPasses || 0) + 1;
                seasonStats.totalPasses = (seasonStats.totalPasses || 0) + 1;
                break;
              case "failed_pass":
                seasonStats.totalPasses = (seasonStats.totalPasses || 0) + 1;
                break;
              case "key_pass":
                seasonStats.keyPasses = (seasonStats.keyPasses || 0) + 1;
                break;
              case "long_pass":
                seasonStats.longPasses = (seasonStats.longPasses || 0) + 1;
                break;
              case "successful_tackle":
                seasonStats.tackles = (seasonStats.tackles || 0) + 1;
                break;
              case "failed_tackle":
                // Track failed tackles but don't count towards successful tackles
                break;
              case "interception":
                seasonStats.interceptions =
                  (seasonStats.interceptions || 0) + 1;
                break;
              case "save":
                seasonStats.saves = (seasonStats.saves || 0) + 1;
                break;
              case "successful_dribble":
                seasonStats.successfulDribbles =
                  (seasonStats.successfulDribbles || 0) + 1;
                seasonStats.totalDribbles =
                  (seasonStats.totalDribbles || 0) + 1;
                break;
              case "failed_dribble":
                seasonStats.totalDribbles =
                  (seasonStats.totalDribbles || 0) + 1;
                break;
              case "appearance":
              case "substitute_appearance":
                seasonStats.appearances = (seasonStats.appearances || 0) + 1;
                break;
              case "substitution_off":
                seasonStats.substitution_off =
                  (seasonStats.substitution_off || 0) + 1;
                break;
              case "distance_run":
                seasonStats.distanceRun =
                  (seasonStats.distanceRun || 0) +
                  (additionalData.distance || 1000);
                break;
              case "sprint":
                seasonStats.sprints = (seasonStats.sprints || 0) + 1;
                break;
              case "minutes_played":
                seasonStats.minutesPlayed =
                  (seasonStats.minutesPlayed || 0) +
                  (additionalData.minutes || 1);
                break;
              case "full_matches":
                seasonStats.fullMatches = (seasonStats.fullMatches || 0) + 1;
                break;
              case "blocked_shot":
                seasonStats.blockedShots = (seasonStats.blockedShots || 0) + 1;
                break;
              case "recovery":
                seasonStats.recoveries = (seasonStats.recoveries || 0) + 1;
                break;
              case "clearance":
                seasonStats.clearances = (seasonStats.clearances || 0) + 1;
                break;
              case "aerial_duel_won":
                seasonStats.aerialDuelsWon =
                  (seasonStats.aerialDuelsWon || 0) + 1;
                break;
              case "foul_won":
                seasonStats.foulsWon = (seasonStats.foulsWon || 0) + 1;
                break;
              case "captain_game":
                seasonStats.captainGames = (seasonStats.captainGames || 0) + 1;
                break;
              case "motm":
                seasonStats.motm = (seasonStats.motm || 0) + 1;
                break;
              case "clean_sheet":
                seasonStats.cleanSheets = (seasonStats.cleanSheets || 0) + 1;
                break;
              case "goals_conceded":
                seasonStats.goalsAgainst =
                  (seasonStats.goalsAgainst || 0) + (additionalData.goals || 0);
                break;
              case "match_rating":
                seasonStats.matchRating =
                  (seasonStats.matchRating || 0) +
                  (additionalData.rating || 6.0);
                seasonStats.matchRatingCount =
                  (seasonStats.matchRatingCount || 0) + 1;
                break;
              case "ball_recovery":
                seasonStats.recoveries = (seasonStats.recoveries || 0) + 1;
                break;
            }

            // Add match event to game log
            const matchEvent = {
              matchId,
              week,
              season,
              statType,
              minute,
              timestamp: Date.now(),
              ...additionalData,
            };

            if (!seasonStats.matches) {
              seasonStats.matches = [];
            }
            if (GAME_LOG_TYPES.has(statType)) {
              delete matchEvent.timestamp;
              seasonStats.matches = [...seasonStats.matches, matchEvent];
            }

            const singleComp = addCompStats(
              player.compStats,
              season,
              team.id,
              [action.payload],
              matchIndex(state.matches, [action.payload]),
              state.leagueData?.leagueName,
            );
            const updatedPlayer = {
              ...player,
              statistics: {
                ...player.statistics,
                [season]: seasonStats,
              },
              ...(singleComp !== player.compStats ? { compStats: singleComp } : {}),
            };
            return updatedPlayer;
          }
          return player;
        });

        return {
          ...team,
          players: updatedPlayers,
        };
      });

      return {
        ...state,
        teams: statsUpdatedTeams,
      };

    // Batch version: processes an array of stat payloads in a single reducer pass.
    // Groups stats by playerId so we only scan teams/players ONCE.
    case gameActions.BATCH_UPDATE_PLAYER_STATS: {
      const payloads = action.payload; // array of { playerId, statType, week, season, minute, matchId, ...additionalData }
      if (!Array.isArray(payloads) || payloads.length === 0) return state;

      // Group by playerId for efficient processing
      const byPlayer = {};
      for (const p of payloads) {
        if (!p.playerId) continue;
        if (!byPlayer[p.playerId]) byPlayer[p.playerId] = [];
        byPlayer[p.playerId].push(p);
      }

      // Fixtures referenced by this batch: per-competition career lines
      const batchMatchById = matchIndex(state.matches, payloads);
      const batchLeagueName = state.leagueData?.leagueName || "League";
      // Cup / European / play-off opponents may be clubs that are only guests in
      // state.teams for the week: the appearance log entry keeps their name so
      // the player's game log can always show who he played
      const batchOpp = new Map();
      const oppNote = (matchId, teamId) => {
        const m = batchMatchById.get(matchId);
        if (!m || !(m.isCup || m.isEuro || m.isPlayoff)) return null;
        const k = `${matchId}|${teamId}`;
        if (!batchOpp.has(k)) {
          const o = matchOpponent(state, m, teamId);
          batchOpp.set(k, o.name !== "Unknown" ? { vs: o.name, ...(o.color ? { vsC: o.color } : {}) } : null);
        }
        return batchOpp.get(k);
      };
      const batchUpdatedTeams = state.teams.map((team) => {
        const updatedPlayers = team.players.map((player) => {
          const playerStats = byPlayer[player.id];
          if (!playerStats) return player;

          // Statistics structure (built on copies: reducers must never mutate
          // the previous state — a replayed action would double-count)
          const season = playerStats[0].season;
          const prevStatistics = player.statistics || {};
          let baseSeason = prevStatistics[season];
          if (!baseSeason) {
            baseSeason = {
              goals: 0,
              assists: 0,
              yellowCards: 0,
              redCards: 0,
              shotsOnTarget: 0,
              totalShots: 0,
              successfulPasses: 0,
              totalPasses: 0,
              tackles: 0,
              interceptions: 0,
              saves: 0,
              cleanSheets: 0,
              goalsAgainst: 0,
              successfulDribbles: 0,
              totalDribbles: 0,
              distanceRun: 0,
              sprints: 0,
              minutesPlayed: 0,
              appearances: 0,
              captainGames: 0,
              wins: 0,
              keyPasses: 0,
              longPasses: 0,
              blockedShots: 0,
              recoveries: 0,
              clearances: 0,
              aerialDuelsWon: 0,
              foulsWon: 0,
              matchRating: 0,
              matchRatingCount: 0,
              penaltySaves: 0,
              skillMoves: 0,
              fullMatches: 0,
              trophies: 0,
              hatTricks: 0,
              substitution_off: 0,
              matches: [],
            };
          }

          const seasonStats = { ...baseSeason };
          const matchEvents = [];

          for (const p of playerStats) {
            const {
              statType,
              week,
              season: ssn,
              minute,
              matchId,
              ...additionalData
            } = p;

            const n = additionalData.count || 1;
            switch (statType) {
              case "goal":
                seasonStats.goals++;
                // Every goal is also a shot on target
                seasonStats.shotsOnTarget++;
                seasonStats.totalShots++;
                break;
              case "assist":
                seasonStats.assists++;
                break;
              case "yellow_card":
                seasonStats.yellowCards++;
                break;
              case "red_card":
                seasonStats.redCards++;
                break;
              case "shot_on_target":
                seasonStats.shotsOnTarget++;
                seasonStats.totalShots++;
                break;
              case "shot_off_target":
                seasonStats.totalShots++;
                break;
              case "successful_pass":
                seasonStats.successfulPasses += n;
                seasonStats.totalPasses += n;
                break;
              case "failed_pass":
                seasonStats.totalPasses += n;
                break;
              case "key_pass":
                seasonStats.keyPasses += n;
                break;
              case "long_pass":
                seasonStats.longPasses += n;
                break;
              case "successful_tackle":
                seasonStats.tackles += n;
                break;
              case "interception":
                seasonStats.interceptions += n;
                break;
              case "save":
                seasonStats.saves++;
                break;
              case "successful_dribble":
                seasonStats.successfulDribbles += n;
                seasonStats.totalDribbles += n;
                break;
              case "failed_dribble":
                seasonStats.totalDribbles += n;
                break;
              case "appearance":
              case "substitute_appearance":
                seasonStats.appearances++;
                break;
              case "substitution_off":
                seasonStats.substitution_off++;
                break;
              case "distance_run":
                seasonStats.distanceRun += additionalData.distance || 1000;
                break;
              case "sprint":
                seasonStats.sprints += n;
                break;
              case "minutes_played":
                seasonStats.minutesPlayed += additionalData.minutes || 1;
                break;
              case "full_matches":
                seasonStats.fullMatches++;
                break;
              case "blocked_shot":
                seasonStats.blockedShots += n;
                break;
              case "recovery":
              case "ball_recovery":
                seasonStats.recoveries += n;
                break;
              case "clearance":
                seasonStats.clearances += n;
                break;
              case "aerial_duel_won":
                seasonStats.aerialDuelsWon += n;
                break;
              case "foul_won":
                seasonStats.foulsWon += n;
                break;
              case "captain_game":
                seasonStats.captainGames++;
                break;
              case "motm":
                seasonStats.motm = (seasonStats.motm || 0) + 1;
                break;
              case "clean_sheet":
                seasonStats.cleanSheets++;
                break;
              case "goals_conceded":
                seasonStats.goalsAgainst += additionalData.goals || 0;
                break;
              case "match_rating":
                seasonStats.matchRating += additionalData.rating || 6.0;
                seasonStats.matchRatingCount++;
                break;
              case "win":
                seasonStats.wins = (seasonStats.wins || 0) + 1;
                break;
              case "hat_trick":
                seasonStats.hatTricks = (seasonStats.hatTricks || 0) + 1;
                break;
              case "penalty_save":
                seasonStats.penaltySaves = (seasonStats.penaltySaves || 0) + 1;
                break;
              case "skill_move":
                seasonStats.skillMoves = (seasonStats.skillMoves || 0) + n;
                break;
            }

            if (GAME_LOG_TYPES.has(statType)) {
              const opp = statType === "appearance" || statType === "substitute_appearance" ? oppNote(matchId, team.id) : null;
              // The log lives under statistics[season] of this player, so the
              // entry's season and playerId are implied (dropping them keeps
              // a full season of logs ~25% smaller in memory and in saves).
              const { playerId: _logPid, ...logData } = additionalData;
              matchEvents.push({
                matchId,
                week,
                statType,
                minute,
                ...logData,
                ...(opp || {}),
              });
            }
          }

          seasonStats.matches = matchEvents.length
            ? [...(seasonStats.matches || []), ...matchEvents]
            : seasonStats.matches || [];

          const compStats = addCompStats(
            player.compStats,
            season,
            team.id,
            playerStats,
            batchMatchById,
            batchLeagueName,
          );
          return {
            ...player,
            statistics: { ...prevStatistics, [season]: seasonStats },
            ...(compStats !== player.compStats ? { compStats } : {}),
          };
        });
        return { ...team, players: updatedPlayers };
      });

      return { ...state, teams: batchUpdatedTeams };
    }

    case gameActions.UPDATE_TRUST:
      return {
        ...state,
        managerTrust: Math.max(0, Math.min(100, action.payload.trust)),
        trustChange: action.payload.change,
      };

    case gameActions.UPDATE_RANKING_CHANGE:
      return {
        ...state,
        previousRanking: action.payload.previousRanking,
        rankingChange: action.payload.change,
      };

    case gameActions.ADD_SUSPENSION:
      const { playerId: suspendedPlayerId, games, cardType } = action.payload;
      return {
        ...state,
        // Only the booked player's club is rebuilt (this runs once per yellow
        // card on every matchday; other clubs keep their objects)
        teams: state.teams.map((team) => !team.players.some((p) => p.id === suspendedPlayerId) ? team : ({
          ...team,
          players: team.players.map((player) => {
            if (player.id === suspendedPlayerId) {
              let newSuspension = player.suspended || 0;
              let newYellowAccumulation = player.yellowCardAccumulation || 0;

              if (cardType === "red_card") {
                newSuspension = Math.max(newSuspension, games); // Red card = immediate suspension
              } else if (cardType === "yellow_card") {
                newYellowAccumulation += 1;
                // 5 yellow cards = 1 game suspension, 10 yellow cards = 2 games
                if (newYellowAccumulation >= 10) {
                  newSuspension = Math.max(newSuspension, 2);
                  newYellowAccumulation = 0; // Reset after suspension
                } else if (newYellowAccumulation >= 5) {
                  newSuspension = Math.max(newSuspension, 1);
                  newYellowAccumulation -= 5; // Keep remaining yellows
                }
              }

              return {
                ...player,
                suspended: newSuspension,
                suspensionAge: 0, // Suspension issued this game
                yellowCardAccumulation: newYellowAccumulation,
              };
            }
            return player;
          }),
        })),
      };

    case gameActions.REDUCE_SUSPENSIONS:
      return {
        ...state,
        // Clubs without a suspended player keep their objects
        teams: state.teams.map((team) => !team.players.some((p) => p.suspended > 0) ? team : ({
          ...team,
          players: team.players.map((player) => {
            if (player.suspended > 0) {
              const newSuspensionAge = (player.suspensionAge || 0) + 1;

              // Only reduce suspension if it's from a previous game (age > 0)
              // New suspensions from this game (age = 0) should not be reduced yet
              if (player.suspensionAge > 0) {
                return {
                  ...player,
                  suspended: Math.max(0, player.suspended - 1),
                  suspensionAge:
                    player.suspended - 1 > 0 ? newSuspensionAge : 0,
                };
              } else {
                return {
                  ...player,
                  suspensionAge: newSuspensionAge,
                };
              }
            }
            return player;
          }),
        })),
      };

    case gameActions.APPLY_INJURIES:
      return {
        ...state,
        teams: applyInjuries(state.teams, action.payload.injuries),
      };

    case gameActions.REDUCE_INJURIES:
      return {
        ...state,
        teams: reduceInjuries(state.teams),
      };

    case gameActions.AGE_PLAYERS:
      return {
        ...state,
        teams: agePlayers(state.teams),
      };

    case gameActions.LOAD_GAME:
      return {
        ...initialGameState,
        ...action.payload,
        // Backfill club systems for saves created before they existed
        facilities: action.payload.facilities || createDefaultFacilities(),
        stadium: action.payload.stadium || createDefaultStadium(),
        staff: action.payload.staff || {},
        staffMarket:
          action.payload.staffMarket && action.payload.staffMarket.length > 0
            ? action.payload.staffMarket
            : generateStaffMarket(6, 0),
        sponsors: action.payload.sponsors || [],
        sponsorOffers: action.payload.sponsorOffers || [],
        pendingEvent: action.payload.pendingEvent || null,
        eventHistory: action.payload.eventHistory || [],
        weeklyReport: action.payload.weeklyReport || null,
        seasonHistory: action.payload.seasonHistory || [],
        training: action.payload.training || defaultTraining(),
        ticketing: action.payload.ticketing || defaultTicketing(),
        awardsHistory: action.payload.awardsHistory || [],
        // (dedupe: older saves could list a signed player at both clubs)
        // (backfill: saves from before per-competition stat lines get them from the match log)
        teams: require("./careerStats").backfillCompStats(
          require("./aiTransfers").dedupeSquads(compactTeamsStats(action.payload.teams), action.payload.playerTeam),
          action.payload.currentSeason,
          action.payload.matches,
          action.payload.leagueData?.leagueName,
        ),
        realNames: action.payload.realNames !== false,
        world: fixCustomWorldEntry(action.payload.world || null, action.payload.teams),
        initialized: true,
        seasonObjectives:
          action.payload.seasonObjectives?.season === action.payload.currentSeason
            ? action.payload.seasonObjectives
            : action.payload.playerTeam
              ? generateSeasonObjectives({ ...initialGameState, ...action.payload })
              : null,
      };

    // Star players of the other big leagues (Golden Ball pool), loaded from the DB
    // Database squads for the manager's upcoming European opponents (europeFlow.js)
    case gameActions.SET_EURO_SQUADS:
      return applyEuroSquads(state, action.payload, buildIncomingTeam);

    case gameActions.SET_WORLD_STARS:
      return state.world && action.payload ? { ...state, world: { ...state.world, stars: action.payload } } : state;

    // Real names & logos for this save: payload = database rows loaded by the Settings screen
    case gameActions.APPLY_REAL_NAMES:
      if (!state.playerTeam || !isRealDataCode(action.payload?.code)) return state;
      return applyRealNames(state, action.payload);
    // … and off again (no code needed)
    case gameActions.REMOVE_REAL_NAMES:
      return state.playerTeam && action.payload?.teams?.length ? removeRealNames(state, action.payload) : state;

    case gameActions.INIT_WORLD: {
      // Saves from before the multi-league world: build it around the current league
      if (state.world || !state.playerTeam || !action.payload?.dbTeams?.length) return state;
      const dbTeams = action.payload.dbTeams;
      const tier = findTierForTeams(state.teams.map((t) => t.id), dbTeams);
      const world = buildWorld({
        dbTeams,
        userTeams: state.teams,
        userTier: tier?.key || null,
        realNames: state.realNames !== false,
        season: state.currentSeason,
        leagueData: state.leagueData,
      });
      const lg = world.meta[world.userLeague] || {};
      return {
        ...state,
        world: advanceWorld(world, Math.max(0, state.currentWeek - 1), getSeasonLength(state)),
        leagueData: { ...state.leagueData, level: lg.level || 1, tierKey: world.userLeague },
      };
    }

    // A career from before the rest of FC 27's leagues were in the game
    case gameActions.EXTEND_WORLD: {
      if (!state.world || !action.payload?.dbTeams?.length) return state;
      const world = extendWorld(state.world, action.payload.dbTeams, Math.max(0, state.currentWeek - 1), getSeasonLength(state), (state.teams || []).filter((t) => !t.guest).map((t) => t.id));
      return world === state.world ? state : { ...state, world };
    }

    case gameActions.SWAP_OBJECTIVE: {
      const set = state.seasonObjectives;
      const { index, altIndex } = action.payload || {};
      if (!set || !set.list[index] || set.list[index].main || !set.alternatives[altIndex]) return state;
      const list = [...set.list];
      const alternatives = [...set.alternatives];
      const out = list[index];
      list[index] = alternatives[altIndex];
      alternatives[altIndex] = out;
      return { ...state, seasonObjectives: { ...set, list, alternatives } };
    }

    case gameActions.SET_TICKETING:
      return { ...state, ticketing: { ...(state.ticketing || defaultTicketing()), ...action.payload } };

    case gameActions.SET_TOTW:
      return {
        ...state,
        totw: action.payload,
      };

    case gameActions.UPDATE_STAMINA:
      const staminaUpdatedTeams = state.teams.map((team) => {
        if (team.id !== action.payload.teamId) return team;
        const updates = action.payload.updates || {}; // { playerId: newFitness }
        return {
          ...team,
          players: team.players.map((p) => {
            if (updates[p.id] !== undefined) {
              return {
                ...p,
                fitness: Math.max(0, Math.min(100, updates[p.id])),
              };
            }
            return p;
          }),
        };
      });
      return { ...state, teams: staminaUpdatedTeams };

    case gameActions.BATCH_UPDATE_STAMINA: {
      // payload: [{ teamId, updates: { playerId: fitness | { fitness, fatigue } } }, ...]
      const byTeam = new Map();
      (action.payload || []).forEach((entry) => {
        byTeam.set(entry.teamId, entry.updates || {});
      });
      if (byTeam.size === 0) return state;
      return {
        ...state,
        teams: state.teams.map((team) => {
          const updates = byTeam.get(team.id);
          if (!updates) return team;
          return {
            ...team,
            players: team.players.map((p) => {
              const u = updates[p.id];
              if (u === undefined) return p;
              if (u && typeof u === "object")
                return {
                  ...p,
                  fitness: Math.max(0, Math.min(100, u.fitness ?? p.fitness ?? 100)),
                  fatigue: Math.max(0, u.fatigue ?? p.fatigue ?? 0),
                };
              return { ...p, fitness: Math.max(0, Math.min(100, u)) };
            }),
          };
        }),
      };
    }

    case gameActions.ADD_CUP_MATCHES:
      return {
        ...state,
        matches: [...state.matches, ...action.payload.matches],
      };

    case gameActions.ADD_MAIL:
      return {
        ...state,
        mailbox: [action.payload, ...(state.mailbox || [])],
      };

    case gameActions.MARK_MAIL_READ:
      return {
        ...state,
        mailbox: (state.mailbox || []).map((m) =>
          m.id === action.payload ? { ...m, read: true } : m,
        ),
      };

    case gameActions.MARK_ALL_MAIL_READ:
      return {
        ...state,
        mailbox: (state.mailbox || []).map((m) => (m.read ? m : { ...m, read: true })),
      };

    case gameActions.ANSWER_MAIL:
      return {
        ...state,
        mailbox: (state.mailbox || []).map((m) =>
          m.id === action.payload.id
            ? { ...m, read: true, answered: action.payload.answer, answeredAt: Date.now() }
            : m,
        ),
      };

    // Ultimate Team season bonus paid into the club (ledgered; idempotent per reward id)
    // Coins from the shared wallet, exchanged for budget (coinRewards.js, Coins screen)
    case gameActions.COIN_EXCHANGE:
      return require("./coinRewards").applyExchange(state, action.payload, pay);

    case gameActions.UT_CAREER_REWARD: {
      const { id, amount, description, subject, body } = action.payload || {};
      if (!state.playerTeam || !(amount > 0) || (state.finances || []).some((f) => f.utRewardId === id)) return state;
      const paid = pay(state, amount, "prize", description || "Ultimate Team season bonus", { utRewardId: id });
      const note = { id: `mail_ut_reward_${id}`, subject: subject || "Ultimate Team bonus", body: body || description || "", type: "finance", read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), link: { screen: "Finances" } };
      return { ...paid, mailbox: [note, ...(paid.mailbox || [])].slice(0, 200) };
    }

    case gameActions.ADD_FINANCE:
      return {
        ...state,
        finances: [action.payload, ...(state.finances || [])],
      };

    case gameActions.UPDATE_TEAM_PLAYERS: {
      const updatedTeamsForPlayers = state.teams.map((team) =>
        team.id === action.payload.teamId
          ? { ...team, players: action.payload.players }
          : team,
      );
      return { ...state, teams: updatedTeamsForPlayers };
    }

    case gameActions.UPDATE_ALL_TEAMS:
      return { ...state, teams: action.payload.teams };

    case gameActions.REFRESH_PLAYER_BADGES: {
      // Re-evaluate badges on the CURRENT squads (after the week's stats
      // landed). payload: { teamIds?: [] } — omitted = every club.
      // updatePlayerBadges mutates, so each player is cloned first.
      const only = action.payload?.teamIds ? new Set(action.payload.teamIds) : null;
      return {
        ...state,
        teams: state.teams.map((team) =>
          only && !only.has(team.id)
            ? team
            : {
                ...team,
                players: team.players.map((p) => {
                  const clone = { ...p };
                  // unchanged players keep their object identity
                  return updatePlayerBadges(clone).length || !p.badges ? clone : p;
                }),
              },
        ),
      };
    }

    case gameActions.ADD_TRANSFER_HISTORY:
      return {
        ...state,
        transferHistory: [action.payload, ...(state.transferHistory || [])],
      };

    case gameActions.ADD_LOAN_LISTING:
      return {
        ...state,
        loanedPlayers: [action.payload, ...(state.loanedPlayers || [])],
      };

    case gameActions.ACCEPT_LOAN_OFFER: {
      const {
        playerId,
        teamId,
        teamName,
        duration,
        loanFee,
        startWeek,
        startSeason,
      } = action.payload;
      const updatedLoanList = (state.loanedPlayers || []).map((l) =>
        l.playerId === playerId && l.active
          ? {
              ...l,
              onLoan: true,
              loanedTo: teamName,
              loanedToId: teamId,
              duration,
              loanFee,
              startWeek,
              startSeason,
            }
          : l,
      );
      // Mark player as loaned out on the team
      const teamsWithLoaned = state.teams.map((team) => {
        if (team.id !== state.playerTeam) return team;
        return {
          ...team,
          players: team.players.map((p) =>
            p.id === playerId
              ? { ...p, loanedOut: true, loanedTo: teamName }
              : p,
          ),
        };
      });
      return {
        ...state,
        loanedPlayers: updatedLoanList,
        teams: teamsWithLoaned,
      };
    }

    case gameActions.UPDATE_ACADEMY: {
      const teamsWithAcademy = state.teams.map((team) =>
        team.id === action.payload.teamId
          ? { ...team, academyPlayers: action.payload.academyPlayers }
          : team,
      );
      return { ...state, teams: teamsWithAcademy };
    }

    // Lock / unlock one prospect by id against the live academy (not a copy
    // of the list the screen rendered), so a press can't be lost to a stale list.
    case gameActions.TOGGLE_ACADEMY_LOCK: {
      const id = action.payload?.playerId;
      const team = state.teams?.find((t) => t.id === state.playerTeam);
      const target = (team?.academyPlayers || []).find((p) => String(p.id) === String(id));
      if (!target) return state;
      const locked = typeof action.payload.locked === "boolean" ? action.payload.locked : !target.locked;
      if (!!target.locked === locked) return state;
      return {
        ...state,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam
            ? { ...t, academyPlayers: t.academyPlayers.map((p) => (p === target ? { ...p, locked } : p)) }
            : t,
        ),
      };
    }

    // One prospect's auto-graduate (academyInsights.js): only offered before he's 16 (then it's the Promote button)
    case gameActions.SET_ACADEMY_AUTO_GRADUATE:
      return setAutoGraduate(state, action.payload?.playerId, action.payload?.on);

    // Academy intake policy (academy.js): { intakeMode: "keep" | "release" }
    case gameActions.SET_ACADEMY_SETTINGS:
      return { ...state, academySettings: { ...(state.academySettings || {}), ...(action.payload || {}) } };

    // Club Look (kits.js): badge / kits free; name or colours cost a fee, once a season
    case gameActions.UPDATE_CLUB_LOOK:
      return applyClubLook(state, action.payload || {}, pay);
    case gameActions.SET_KIT_AUTO_NEW:
      return setKitAutoNew(state, action.payload || {});

    // ── Club systems ──────────────────────────────────────────────────────

    case gameActions.UPGRADE_FACILITY: {
      const { key } = action.payload;
      const facilities = state.facilities || createDefaultFacilities();
      const current = facilities[key]?.level ?? 1;
      const cost = getFacilityUpgradeCost(key, current);
      const team = state.teams.find((t) => t.id === state.playerTeam);
      if (!team || !isFinite(cost) || team.budget < cost) return state;

      const nextFacilities = {
        ...facilities,
        [key]: { level: current + 1 },
      };
      const def = FACILITY_DEFS[key];
      return {
        ...state,
        facilities: nextFacilities,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam ? { ...t, budget: t.budget - cost } : t,
        ),
        finances: [
          {
            id: `fin_facility_${key}_${Date.now()}`,
            type: "facility",
            description: `${def.name} upgraded to level ${current + 1}`,
            amount: -cost,
            balance: team.budget - cost,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
          ...(state.finances || []),
        ],
      };
    }

    case gameActions.UPGRADE_STAND: {
      const { standKey } = action.payload;
      const stadium = state.stadium || createDefaultStadium();
      const stand = stadium.stands?.[standKey];
      if (!stand) return state;
      const cost = getStandUpgradeCost(standKey, stand.level);
      const team = state.teams.find((t) => t.id === state.playerTeam);
      if (!team || !isFinite(cost) || team.budget < cost) return state;

      const nextLevel = stand.level + 1;
      const nextStadium = {
        ...stadium,
        stands: {
          ...stadium.stands,
          [standKey]: { level: nextLevel, seats: getStandSeats(nextLevel) },
        },
      };
      return {
        ...state,
        stadium: nextStadium,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam ? { ...t, budget: t.budget - cost } : t,
        ),
        finances: [
          {
            id: `fin_stand_${standKey}_${Date.now()}`,
            type: "facility",
            description: `${STADIUM_STANDS[standKey].name} expanded to level ${nextLevel}`,
            amount: -cost,
            balance: team.budget - cost,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
          ...(state.finances || []),
        ],
      };
    }

    case gameActions.SET_STADIUM_OPTION: {
      const { option, value } = action.payload; // option: seatTier|roof|floodlights|pitch
      const stadium = state.stadium || createDefaultStadium();
      const team = state.teams.find((t) => t.id === state.playerTeam);
      if (!team) return state;

      const tables = {
        seatTier: SEAT_TIERS,
        roof: ROOF_OPTIONS,
        floodlights: FLOODLIGHT_OPTIONS,
        pitch: PITCH_OPTIONS,
      };
      const table = tables[option];
      if (!table) return state;
      const chosen = table.find((o) => o.id === value);
      if (!chosen) return state;

      // Seat tier is charged per seat; the others are flat fees
      let cost = chosen.cost || 0;
      if (option === "seatTier") {
        cost = getStadiumCapacity(stadium) * (chosen.costPerSeat || 0);
      }
      if (team.budget < cost) return state;

      return {
        ...state,
        stadium: { ...stadium, [option]: value },
        teams: state.teams.map((t) =>
          t.id === state.playerTeam ? { ...t, budget: t.budget - cost } : t,
        ),
        finances:
          cost > 0
            ? [
                {
                  id: `fin_stadium_${option}_${Date.now()}`,
                  type: "facility",
                  description: `Stadium ${option} set to ${chosen.name}`,
                  amount: -cost,
                  balance: team.budget - cost,
                  week: state.currentWeek,
                  season: state.currentSeason,
                  timestamp: Date.now(),
                },
                ...(state.finances || []),
              ]
            : state.finances,
      };
    }

    case gameActions.SET_STADIUM_COSMETIC: {
      const stadium = state.stadium || createDefaultStadium();
      return {
        ...state,
        stadium: { ...stadium, ...action.payload },
      };
    }

    case gameActions.HIRE_STAFF: {
      const { candidate } = action.payload;
      if (!candidate) return state;
      const team = state.teams.find((t) => t.id === state.playerTeam);
      if (!team) return state;
      const signingFee = Math.round(candidate.wage * 4);
      if (team.budget < signingFee) return state;

      const previous = state.staff?.[candidate.role];
      return {
        ...state,
        staff: { ...(state.staff || {}), [candidate.role]: candidate },
        staffMarket: (state.staffMarket || []).filter(
          (c) => c.id !== candidate.id,
        ),
        teams: state.teams.map((t) =>
          t.id === state.playerTeam
            ? { ...t, budget: t.budget - signingFee }
            : t,
        ),
        finances: [
          {
            id: `fin_staff_${candidate.id}`,
            type: "staff",
            description: `Hired ${candidate.name} as ${STAFF_ROLES[candidate.role]?.name || candidate.role}${previous ? ` (replacing ${previous.name})` : ""}`,
            amount: -signingFee,
            balance: team.budget - signingFee,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
          ...(state.finances || []),
        ],
      };
    }

    case gameActions.FIRE_STAFF: {
      const { role } = action.payload;
      if (!state.staff?.[role]) return state;
      const nextStaff = { ...state.staff };
      const removed = nextStaff[role];
      delete nextStaff[role];
      const severance = Math.round((removed?.wage || 0) * 2);
      return {
        ...state,
        staff: nextStaff,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam
            ? { ...t, budget: t.budget - severance }
            : t,
        ),
        finances: [
          {
            id: `fin_severance_${role}_${Date.now()}`,
            type: "staff",
            description: `Severance paid to ${removed?.name || role}`,
            amount: -severance,
            balance: 0,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
          ...(state.finances || []),
        ],
      };
    }

    case gameActions.REFRESH_STAFF_MARKET: {
      const team = state.teams.find((t) => t.id === state.playerTeam);
      const bias = Math.round(((team?.reputation ?? 60) - 60) / 3);
      return {
        ...state,
        staffMarket: generateStaffMarket(6, bias),
      };
    }

    case gameActions.SIGN_SPONSOR: {
      const { offer } = action.payload;
      if (!offer) return state;
      return {
        ...state,
        sponsors: [
          ...(state.sponsors || []),
          {
            ...offer,
            signedSeason: state.currentSeason,
            signedWeek: state.currentWeek,
          },
        ],
        sponsorOffers: (state.sponsorOffers || []).filter(
          (o) => o.id !== offer.id,
        ),
      };
    }

    case gameActions.REFRESH_SPONSOR_OFFERS: {
      const team = state.teams.find((t) => t.id === state.playerTeam);
      const commercialLevel = getFacilityLevel(
        state.facilities,
        "commercialDept",
      );
      const reputation = team?.reputation ?? 60;
      const signedTypes = new Set((state.sponsors || []).map((s) => s.type));
      const offers = Object.keys(SPONSOR_TYPES)
        .filter((t) => !signedTypes.has(t))
        .map((t) => generateSponsorOffer(t, reputation, commercialLevel));
      return { ...state, sponsorOffers: offers };
    }

    case gameActions.SET_PENDING_EVENT:
      return { ...state, pendingEvent: action.payload };

    case gameActions.RESOLVE_EVENT:
      // randomEvents.js applies every effect (academy prodigy, named player,
      // fans, pitch, board, facilities) and leaves an outcome card behind.
      return resolveClubEvent(state, action.payload?.event, action.payload?.choiceIndex);

    case gameActions.CLEAR_EVENT_OUTCOME:
      return state.eventOutcome ? { ...state, eventOutcome: null } : state;

    case gameActions.APPLY_WEEKLY_FINANCES: {
      const { income, costs, report } = action.payload;
      const team = state.teams.find((t) => t.id === state.playerTeam);
      if (!team) return state;
      const net = (income || 0) + (costs || 0);
      const newBalance = team.budget + net;
      const entries = [];
      if (income > 0) {
        entries.push({
          id: `fin_income_w${state.currentWeek}_${Date.now()}`,
          type: "income",
          description: `Weekly income (week ${state.currentWeek})`,
          amount: income,
          balance: newBalance,
          week: state.currentWeek,
          season: state.currentSeason,
          timestamp: Date.now(),
        });
      }
      if (costs < 0) {
        entries.push({
          id: `fin_costs_w${state.currentWeek}_${Date.now()}`,
          type: "wage",
          description: `Weekly costs (week ${state.currentWeek})`,
          amount: costs,
          balance: newBalance,
          week: state.currentWeek,
          season: state.currentSeason,
          timestamp: Date.now(),
        });
      }
      return {
        ...state,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam ? { ...t, budget: newBalance } : t,
        ),
        finances: [...entries, ...(state.finances || [])].slice(0, 400),
        weeklyReport: report || null,
      };
    }

    case gameActions.SET_TRAINING:
      return {
        ...state,
        training: { ...(state.training || defaultTraining()), ...action.payload },
      };

    // Friendlies (friendlies.js): booked with a fee, guest squads synced like cup opponents
    case gameActions.SCHEDULE_FRIENDLY: {
      const booked = scheduleFriendly(state, action.payload || {});
      return booked === state ? state : progressEurope(booked, { buildTeam: buildIncomingTeam });
    }
    case gameActions.CANCEL_FRIENDLY: {
      const cancelled = cancelFriendly(state, action.payload?.matchId);
      return cancelled === state ? state : progressEurope(cancelled, { buildTeam: buildIncomingTeam });
    }

    case gameActions.FINALIZE_MATCHDAY:
      // A friendly never touches the table, season stats, board or discipline
      if (isFriendlyResult(state, action.payload))
        return finalizeFriendly(state, action.payload, {
          injuryDurationMult: Math.max(0.5, 1 - (getFacilityLevel(state.facilities, "medicalCentre") - 1) * 0.04 - staffRating(state, "physio") * 0.003),
        });
      return finalizeMatchday(state, action.payload, {
        gameReducer,
        gameActions,
        calculateTrustChange,
        injuryDurationMult: Math.max(
          0.5,
          1 -
            (getFacilityLevel(state.facilities, "medicalCentre") - 1) * 0.04 -
            staffRating(state, "physio") * 0.003,
        ),
      });

    case gameActions.RECORD_SEASON_HISTORY: {
      return {
        ...state,
        seasonHistory: [
          ...(state.seasonHistory || []),
          action.payload,
        ].slice(-20),
      };
    }

    default:
      return state;
  }
};

// Generate season fixtures: double round robin with balanced home/away (no club
// plays more than two home or two away games in a row; see sim.doubleRoundRobin)
// — or the league's own format (rules: leagueRules.js, leagueFormat.js)
export const generateSeasonFixtures = (teams, seedKey = null, rules = null) => {
  const fixtures = [];
  let matchId = 1;
  // A new calendar every season: the draw order is seeded by season + league
  const teamIds = seedKey != null ? seededShuffle(teams.map((team) => team.id), seeded(hashStr(`fixtures|${seedKey}`))) : teams.map((team) => team.id);
  (seasonFormat(rules, teamIds)?.fx || doubleRoundRobin(teamIds.length)).forEach((round, r) => {
    round.forEach(([h, a]) => {
      fixtures.push(createMatch({ id: matchId++, homeTeam: teamIds[h], awayTeam: teamIds[a], week: r + 1, season: 1 }));
    });
  });
  return fixtures;
};

/** What a season on these rules looks like when its fixtures alone don't say (a split to come), or null. */
const seasonFormatOf = (rules, teams, season) => {
  const f = seasonFormat(rules, (teams || []).map((t) => t.id));
  return f ? { season, rounds: f.rounds, splitAt: f.splitAt, splitDone: false } : null;
};

/** Last five league results for the user's club as -1 (all lost) … 1 (all won). */
// Saves from before custom clubs got their own world entry: drop the replaced club's database id
function fixCustomWorldEntry(world, teams) {
  if (!world || !world.teams || typeof world.teams !== "object") return world;
  const ids = (teams || []).filter((t) => t?.isCustom).map((t) => String(t.id));
  let next = null;
  for (const id of ids) {
    const e = world.teams[id];
    if (!e || (e.dbId == null && e.generated)) continue;
    next = next || { ...world.teams };
    next[id] = { ...e, dbId: null, generated: true };
  }
  return next ? { ...world, teams: next } : world;
}

export function recentForm(state) {
  const me = state.playerTeam;
  const last = (state.matches || [])
    .filter((m) => m.played && !m.isFriendly && (m.homeTeam === me || m.awayTeam === me))
    .sort((a, b) => b.week - a.week)
    .slice(0, 5);
  if (!last.length) return 0;
  const pts = last.reduce((s, m) => {
    const f = m.homeTeam === me ? m.homeScore : m.awayScore;
    const a = m.homeTeam === me ? m.awayScore : m.homeScore;
    return s + (f > a ? 1 : f === a ? 0 : -1);
  }, 0);
  return pts / last.length;
}

// Calculate trust change based on match result
/**
 * Board confidence after a competitive result (friendlies: 0).
 *
 * The board judge the result against what the two squads should produce:
 *   strength   the best XI each club can field today (injured and suspended
 *              players left out)
 *   expected   points the board expect from that gap and the venue (fitted to
 *              what the match engine produces): about 0.3 away at a side 10
 *              OVR stronger, 1.5 at home to an equal one, 2.5 at home to a
 *              side 10 OVR weaker, less 0.15 benefit of the doubt
 *   result     (points won − expected) × 3.5 (× 2.6 when below expectation),
 *              plus 0.6 per goal of margin better / worse than the gap
 *              suggests (±3 goals at most)
 *   form       on a good run (over 2 points a game over the last five) a
 *              setback costs 25% less; on a poor run (under 1) a good result
 *              earns 20% more
 * A win always gains something, a defeat always costs at least 1; ±18 at most.
 * The 20th strongest squad losing 0-1 at the strongest: about −1; drawing
 * there: about +4; winning there: about +12.
 */
const XI_FALLBACK = 60;
export function availableStrength(team) {
  const fit = (team?.players || []).filter((p) => !(p.injured > 0) && !(p.suspended > 0) && !(p.injury?.gamesOut > 0));
  const top = fit.map((p) => p.overall || 0).sort((a, b) => b - a).slice(0, 11);
  if (!top.length) return team?.rating || (team?.reputation ? team.reputation * 0.85 : XI_FALLBACK);
  while (top.length < 11) top.push(Math.max(40, (top[top.length - 1] || XI_FALLBACK) - 8));
  return top.reduce((s, x) => s + x, 0) / top.length;
}

/** Points a game over the club's last five competitive results before `match` (null: fewer than 3). */
export function boardForm(state, teamId, match) {
  const me = String(teamId);
  const season = state?.currentSeason;
  const games = (state?.matches || [])
    .filter((m) => m && m.played && !m.isFriendly && m.id !== match?.id && (String(m.homeTeam) === me || String(m.awayTeam) === me) && (m.season ?? season) === season)
    .sort((a, b) => (b.week || 0) - (a.week || 0))
    .slice(0, 5);
  if (games.length < 3) return null;
  const pts = games.reduce((t, m) => {
    const home = String(m.homeTeam) === me;
    const f = home ? m.homeScore : m.awayScore;
    const a = home ? m.awayScore : m.homeScore;
    return t + (f > a ? 3 : f === a ? 1 : 0);
  }, 0);
  return pts / games.length;
}

export const calculateTrustChange = (playerTeamId, match, teams, state = null) => {
  if (!match || match.isFriendly) return 0;
  const me = String(playerTeamId);
  const isHome = String(match.homeTeam) === me;
  if (!isHome && String(match.awayTeam) !== me) return 0;
  const gf = Number(isHome ? match.homeScore : match.awayScore) || 0;
  const ga = Number(isHome ? match.awayScore : match.homeScore) || 0;
  const oppId = isHome ? match.awayTeam : match.homeTeam;
  const find = (id) =>
    (teams || []).find((t) => String(t.id) === String(id)) ||
    (state?.euroTeams || []).find((t) => String(t.id) === String(id)) ||
    (state?.world?.teams?.[String(id)] ? { rating: state.world.teams[String(id)].rating } : null);
  const mine = find(playerTeamId);
  const opp = find(oppId);
  if (!mine || !opp) return 0;
  // Fitted to the match engine's results (league games by best-XI gap, home
  // side's view): points ≈ 1.5 + 1.15·tanh((gap + 0.5) / 9), about 2.75
  // points shared per game; goal difference ≈ 0.1 + 0.18·gap
  const x = availableStrength(mine) - availableStrength(opp);
  // …less a little benefit of the doubt: a run of par results edges confidence up
  const expected = Math.max(0.1, (isNeutral(match) ? 1.375 + 1.15 * Math.tanh(x / 9) : isHome ? 1.5 + 1.15 * Math.tanh((x + 0.5) / 9) : 1.25 + 1.15 * Math.tanh((x - 0.5) / 9)) - 0.15);
  const expGD = (isHome ? 0.1 : -0.1) + 0.18 * x;
  // A shoot-out: a draw over 90/120 minutes, a little extra for winning it
  let points = gf > ga ? 3 : gf === ga ? 1 : 0;
  if (gf === ga && match.shootout) {
    const won = isHome ? match.shootout.home > match.shootout.away : match.shootout.away > match.shootout.home;
    points += won ? 0.5 : -0.25;
  }
  const gap = points - expected;
  let delta = gap * (gap >= 0 ? 3.5 : 2.6);
  delta += Math.max(-3, Math.min(3, gf - ga - expGD)) * 0.6;
  const form = state ? boardForm(state, playerTeamId, match) : null;
  // Form: a setback on a good run is forgiven a little; a good result that
  // ends a bad run is a relief
  if (form != null && delta < 0 && form > 2) delta *= 0.75;
  if (form != null && delta > 0 && form < 1) delta *= 1.2;
  if (gf > ga) delta = Math.max(1, delta);
  if (gf < ga) delta = Math.min(-1, delta);
  return Math.round(Math.max(-18, Math.min(18, delta)));
};

// Get team-specific trust cutoff for job security
export const getTeamTrustCutoff = (teamReputation) => {
  if (teamReputation >= 90) {
    return 65; // Top teams demand high performance
  } else if (teamReputation >= 75) {
    return 55; // Good teams still have expectations
  } else if (teamReputation >= 60) {
    return 45; // Mid-tier teams are more forgiving
  } else if (teamReputation >= 40) {
    return 35; // Lower teams give more time
  } else {
    return 25; // Bottom teams are desperate
  }
};

// ============================================================
// PLAYER DEVELOPMENT & AGING SYSTEM
// ============================================================

// Age players at end of season. Development is applied as a change to the
// player's real overall (so goalkeepers and specialists keep sensible
// ratings), capped by potential; value and wage move with the change.
export const agePlayers = (teams) => {
  const rnd = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];
  return teams.map((team) => ({
    ...team,
    players: team.players.map((player) => {
      const age = player.age || 25;
      const newAge = age + 1;
      const pot = Math.max(player.potential || player.overall, player.overall);
      let delta;
      if (age <= 21) delta = rnd(1, 4);
      else if (age <= 24) delta = rnd(0, 3);
      else if (age <= 28) delta = rnd(0, 1);
      else if (age <= 31) delta = rnd(-1, 0);
      else if (age <= 33) delta = rnd(-2, -1);
      else delta = rnd(-4, -2);
      if (delta > 0) delta = Math.min(delta, Math.max(0, pot - player.overall));
      const overall = Math.max(30, Math.min(99, player.overall + delta));
      const attrs = {};
      ATTRS.forEach((k) => {
        if (player[k] == null) return;
        const physicalDecline = delta < 0 && (k === "pace" || k === "physical") ? -1 : 0;
        attrs[k] = Math.max(10, Math.min(99, player[k] + delta + physicalDecline + rnd(-1, 1)));
      });
      const ageFactor = newAge >= 33 ? 0.75 : newAge >= 30 ? 0.88 : newAge <= 23 ? 1.08 : 1;
      const value = Math.max(25000, Math.round((player.value || 100000) * (1 + 0.1 * delta) * ageFactor));
      const wage = Math.max(1000, Math.round((player.wage || 5000) * Math.max(0.9, 1 + 0.04 * delta)));
      return {
        ...player,
        ...attrs,
        age: newAge,
        overall,
        exactOverall: overall,
        potential: Math.max(pot, overall),
        contract: Math.max(0, (player.contract ?? 3) - 1),
        value,
        wage,
      };
    }),
  }));
};

const randomGrowth = (max) => {
  if (max <= 0) return 0;
  return Math.floor(Math.random() * (max + 1));
};

const randomDecline = (max) => {
  if (max <= 0) return 0;
  return Math.floor(Math.random() * (max + 1));
};

const calculateOverall = (player) => {
  const attrs = [
    player.pace,
    player.shooting,
    player.passing,
    player.defending,
    player.dribbling,
    player.physical,
  ];
  return Math.floor(attrs.reduce((sum, a) => sum + a, 0) / 6);
};

// ============================================================
// INJURY SYSTEM
// ============================================================

// Generate injuries after a match
export const generateInjuries = (team, matchIntensity = 50) => {
  const injuredPlayers = [];
  const baseInjuryChance = 0.02 + (matchIntensity / 100) * 0.05; // 2-7% base chance per player

  team.players.forEach((player) => {
    if (Math.random() < baseInjuryChance) {
      const severity = determineInjurySeverity();
      const gamesOut = getInjuryDuration(severity);
      injuredPlayers.push({
        playerId: player.id,
        playerName: player.name,
        severity,
        gamesOut,
        type: getInjuryType(),
      });
    }
  });

  return injuredPlayers;
};

const determineInjurySeverity = () => {
  const roll = Math.random();
  if (roll < 0.5) return "minor"; // 50% chance
  if (roll < 0.8) return "moderate"; // 30% chance
  if (roll < 0.95) return "serious"; // 15% chance
  return "severe"; // 5% chance
};

const getInjuryDuration = (severity) => {
  switch (severity) {
    case "minor":
      return 1 + Math.floor(Math.random() * 2); // 1-2 games
    case "moderate":
      return 2 + Math.floor(Math.random() * 4); // 2-5 games
    case "serious":
      return 5 + Math.floor(Math.random() * 8); // 5-12 games
    case "severe":
      return 10 + Math.floor(Math.random() * 15); // 10-24 games
    default:
      return 1;
  }
};

const injuryTypes = [
  "Hamstring strain",
  "Ankle sprain",
  "Knee injury",
  "Groin pull",
  "Calf strain",
  "Shoulder injury",
  "Back problem",
  "Concussion",
  "Thigh muscle strain",
  "Foot injury",
  "Hip flexor",
  "Achilles issue",
];

const getInjuryType = () => {
  return injuryTypes[Math.floor(Math.random() * injuryTypes.length)];
};

// Apply injuries to team
export const applyInjuries = (teams, injuries) => {
  return teams.map((team) => {
    const teamInjuries = injuries.filter((i) =>
      team.players.some((p) => p.id === i.playerId),
    );
    if (teamInjuries.length === 0) return team;

    return {
      ...team,
      players: team.players.map((player) => {
        const injury = teamInjuries.find((i) => i.playerId === player.id);
        if (injury) {
          return {
            ...player,
            injured: injury.gamesOut,
            injuryType: injury.type,
            injurySeverity: injury.severity,
          };
        }
        return player;
      }),
    };
  });
};

// Reduce injury durations after each week
export const reduceInjuries = (teams) => {
  return teams.map((team) => ({
    ...team,
    players: team.players.map((player) => {
      if (player.injured > 0) {
        return {
          ...player,
          injured: player.injured - 1,
          injuryType: player.injured - 1 <= 0 ? null : player.injuryType,
          injurySeverity:
            player.injured - 1 <= 0 ? null : player.injurySeverity,
        };
      }
      return player;
    }),
  }));
};

// ============================================================
// CUP COMPETITION SYSTEM
// ============================================================

// Generate cup fixtures (knockout tournament)
export const generateCupFixtures = (teams, cupName = "FA Cup") => {
  // Randomly pair teams for knockout rounds
  const shuffled = [...teams].sort(() => Math.random() - 0.5);
  const fixtures = [];
  let matchId = 10000; // High IDs to avoid clash with league

  for (let i = 0; i < shuffled.length; i += 2) {
    if (i + 1 < shuffled.length) {
      fixtures.push(
        createMatch({
          id: matchId++,
          homeTeam: shuffled[i].id,
          awayTeam: shuffled[i + 1].id,
          week: 20, // Cup matches start mid-season
          season: 1,
          competition: cupName,
          round: "Round 1",
          isCup: true,
        }),
      );
    }
  }

  return fixtures;
};

// Generate next cup round
export const generateNextCupRound = (winners, cupName, round, week) => {
  if (winners.length < 2) return [];

  const shuffled = [...winners].sort(() => Math.random() - 0.5);
  const fixtures = [];
  let matchId = 20000 + Math.floor(Math.random() * 10000);

  const roundNames = [
    "Round 1",
    "Round 2",
    "Round 3",
    "Quarter Final",
    "Semi Final",
    "Final",
  ];
  const roundIndex = roundNames.indexOf(round);
  const nextRound =
    roundIndex >= 0 && roundIndex < roundNames.length - 1
      ? roundNames[roundIndex + 1]
      : "Final";

  for (let i = 0; i < shuffled.length; i += 2) {
    if (i + 1 < shuffled.length) {
      fixtures.push(
        createMatch({
          id: matchId++,
          homeTeam: shuffled[i],
          awayTeam: shuffled[i + 1],
          week,
          season: 1,
          competition: cupName,
          round: nextRound,
          isCup: true,
        }),
      );
    }
  }

  return fixtures;
};

// ============================================================
// SEASON SUMMARY
// ============================================================

// Generate end-of-season summary
export const generateSeasonSummary = (state) => {
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const leagueEntry = state.league.find((e) => e.teamId === state.playerTeam);

  if (!playerTeam || !leagueEntry) return null;

  // Top scorer
  let topScorer = null;
  let topScorerGoals = 0;
  playerTeam.players.forEach((p) => {
    const stats = p.statistics?.[state.currentSeason];
    const goals = stats?.goals || 0;
    if (goals > topScorerGoals) {
      topScorerGoals = goals;
      topScorer = p;
    }
  });

  // Top assister
  let topAssister = null;
  let topAssists = 0;
  playerTeam.players.forEach((p) => {
    const stats = p.statistics?.[state.currentSeason];
    const assists = stats?.assists || 0;
    if (assists > topAssists) {
      topAssists = assists;
      topAssister = p;
    }
  });

  // Prize money based on position
  const position = require("./standings").standingPosition(state.league, state.playerTeam);
  let prizeMoney = 0;
  if (position === 1) prizeMoney = 50000000;
  else if (position <= 4) prizeMoney = 30000000;
  else if (position <= 6) prizeMoney = 15000000;
  else if (position <= 10) prizeMoney = 8000000;
  else if (position <= 17) prizeMoney = 3000000;
  else prizeMoney = 1000000;

  return {
    season: state.currentSeason,
    position,
    played: leagueEntry.played,
    won: leagueEntry.won,
    drawn: leagueEntry.drawn,
    lost: leagueEntry.lost,
    goalsFor: leagueEntry.goalsFor,
    goalsAgainst: leagueEntry.goalsAgainst,
    points: leagueEntry.points,
    topScorer: topScorer
      ? { name: topScorer.name, goals: topScorerGoals }
      : null,
    topAssister: topAssister
      ? { name: topAssister.name, assists: topAssists }
      : null,
    prizeMoney,
    budget: playerTeam.budget,
  };
};

// Hooks that run after the season/week moves on: the domestic cup (draws,
// prize money) and the weekly dressing-room update. Both are idempotent, so
// the reducer's internal recursion can trigger them more than once safely.
const HOOKED_ACTIONS = new Set([
  gameActions.INITIALIZE_GAME_WITH_DATA,
  gameActions.ADVANCE_WEEK,
  gameActions.ADVANCE_SEASON,
  gameActions.FINALIZE_MATCHDAY,
]);

// Mail settings (mailSettings.js): the settings action, and muted mail categories
// dropped as they are created
// Staff ratings follow the club's league, old sponsor offers are re-priced
// (staffRelativity.js, sponsors.js) — after every action
// Fixtures get their date and kick-off time as they are created, old saves
// on load (schedule.js: league Fri–Mon, Europe Tue/Wed, cup finals Saturday)
// Draw ceremonies (draws.js): attending / skipping a draw mail, the draw setting
const drawsReducerCore = (state, action) => withDraws(state, action, scheduledReducerCore);
// In the red at the season's end (insolvency.js): the choice to sell or move on
export const gameReducer = (state, action) => {
  // Everything below reads the calendar and the database of the career's own edition (edition.js)
  if (action.type === gameActions.LOAD_GAME) setActiveEdition(editionOf(action.payload));
  else if (action.type === gameActions.INITIALIZE_GAME_WITH_DATA) {
    if (action.payload?.edition) setActiveEdition(action.payload.edition);
  } else if (state?.playerTeam) setActiveEdition(editionOf(state));
  // A player career: the same club and league, but it's the player's life (playercareer/pcReducer.js)
  if (state?.pc || action.payload?.playerCareer || (action.type === gameActions.LOAD_GAME && action.payload?.pc)) return require("../playercareer/pcReducer").pcReducer(state, action, editionReducer);
  return editionReducer(state, action);
};
const editionReducer = (state, action) => withCoins(state, insolvencyHooks(worldRecordHooks(state, relativityHooks(difficultyIncome(state, withMailSettings(state, action, drawsReducerCore), action)), action), action), action);
// Coins for the manager's achievements (coinRewards.js)
function withCoins(prev, next, action) {
  try {
    return require("./coinRewards").coinHooks(prev, next, action);
  } catch (e) {
    console.warn("Coin rewards failed:", e);
    return next;
  }
}
// Records that outlive the career's squads (after every action):
//  • a player leaving the career's squads keeps his record here (leagueAlumni.js);
//  • the world's trophies on the records of the players who won them
//    (worldTrophies.js) — at the season's end from the season just played
function worldRecordHooks(prev, next, action) {
  let s = next;
  try {
    s = require("./leagueAlumni").noteLeavers(prev, s, action);
  } catch (e) {
    console.warn("League alumni failed:", e);
  }
  try {
    // Academy graduates who left the league stay on the Graduates tab (academyInsights.js)
    s = noteGraduateLeavers(prev, s, action);
  } catch (e) {
    console.warn("Graduate records failed:", e);
  }
  try {
    // New arrivals in the manager's squad: stamped for Sell & Loan's "new" tag (sales.js)
    s = noteJoiners(prev, s, action);
  } catch (e) {
    console.warn("New arrivals failed:", e);
  }
  try {
    // Players who leave the club keep the figures the manager knew (knownPlayers.js)
    s = require("./knownPlayers").noteKnownLeavers(prev, s, action);
  } catch (e) {
    console.warn("Known players failed:", e);
  }
  try {
    // Whoever has just been sold is worth his fee, wherever he is now (lastFee.js)
    s = require("./lastFee").feeHooks(prev, s, action);
  } catch (e) {
    console.warn("Transfer values failed:", e);
  }
  try {
    const WT = require("./worldTrophies");
    if (action?.type === gameActions.ADVANCE_SEASON && !action._closed && prev?.playerTeam) s = WT.awardWorldTrophies(prev, s, { seasonEnd: true });
    else if ((action?.type === gameActions.FINALIZE_MATCHDAY || action?.type === gameActions.ADVANCE_WEEK) && s?.playerTeam) s = WT.awardWorldTrophies(s, s);
  } catch (e) {
    console.warn("World trophies failed:", e);
  }
  return s;
}
// The table is always stored in table order (standings.js), so anything that
// reads a position from the array index agrees with the Standings screen
const inTableOrder = (next, prev) => {
  const rows = next?.league;
  if (!Array.isArray(rows) || rows === prev?.league || rows.length < 2) return next;
  const { compareStandings } = require("./standings");
  for (let i = 1; i < rows.length; i++) if (compareStandings(rows[i - 1], rows[i]) > 0) return { ...next, league: [...rows].sort(compareStandings) };
  return next;
};
// Summer tournaments (tournaments.js): the invitation, the manager's answer, the start
const scheduledReducerCore = (state, action) => inTableOrder(ensureSchedule(tournamentHooks(state, gameReducerCore(state, action), action), state), state);

const gameReducerCore = (state, action) => {
  // Developer mode (developer.js): everything about the club and its players
  if (action.type === "DEV_EDIT") return require("./developer").devReducer(state, action);
  // World Cup / continental / Club World Cup mode (tournaments.js, tournamentMode.js)
  if (isTournamentAction(action.type)) return tournamentReducer(state, action, { convertDbPlayerToGamePlayer, createTeam, reduce: coreReducer });
  // Ground builder, stands, sponsors, fans and staff live in clubReducer.js
  if (isClubAction(action.type)) return clubReducer(state, action);
  // Scouting trips (scoutMissions.js, Scout screen)
  if (isScoutAction(action.type)) return scoutReducer(state, action);
  // Transfer / loan talks: offers rejected, talks shut for a while (negotiations.js)
  if (action.type === "NEGOTIATION_REJECTED") return require("./negotiations").negotiationReducer(state, action);
  // Loans in (loans.js); season-long loans end after the awards, before the rollover
  // (the borrowed player is the live one from his parent club, history intact)
  if (action.type === gameActions.RENEW_CONTRACT) return require("./contracts").renewContract(state, action.payload?.playerId, action.payload || {});
  if (action.type === gameActions.SET_ASSISTANT_CONTRACTS) return require("./contracts").setAssistantContracts(state, !!action.payload?.on);
  if (action.type === gameActions.AI_WORLD_SIGNINGS) return aiWorldSignings(state, action.payload || {});
  // Players listed for sale (sales.js): offers, a loan club's approach, sell-on clauses
  if (isSaleAction(action.type)) return saleReducer(state, action);
  if (isLoanAction(action.type))
    return loanReducer(state, action.payload?.player
      ? { ...action, payload: { ...action.payload, player: liveSigning(state, action.payload.player, { terms: false }) } }
      : action);
  if (action.type === gameActions.ADVANCE_SEASON && action._closed && state?.playerTeam) state = endLoans(state, { seasonEnd: true });
  // Career results archive (headToHead.js): the season's results and final
  // table/player lines are kept before the fixtures are replaced or the
  // manager moves on
  if (state?.playerTeam && ((action.type === gameActions.ADVANCE_SEASON && !action._closed) || action.type === gameActions.TAKE_JOB)) {
    try {
      state = syncCareerResults(state);
      if (action.type === gameActions.ADVANCE_SEASON) state = snapshotSeason(state);
      // Anything decided at the very end (the title, a late final): on the players' records
      if (action.type === gameActions.ADVANCE_SEASON) state = require("./playerTrophies").awardPlayerTrophies(state);
    } catch (e) {
      console.warn("Career results archive failed:", e);
    }
  }
  const next = clubHooks(state, coreReducer(state, action), action);
  // Old saves: rebuild the archive from what survives (once), then keep it current
  if (action.type === gameActions.LOAD_GAME) {
    const loaded = ensureCareerResults(next);
    try {
      return ensureSackedOffers(loaded); // old saves dismissed with 3 offers get the 5
    } catch (e) {
      console.warn("Job offers refresh failed:", e);
      return loaded;
    }
  }
  // A new club: its board's limits, by mail (jobSecurity.ensureBoardPatience)
  if (action.type === gameActions.TAKE_JOB && next !== state && next?.playerTeam) {
    let s = next;
    try {
      s = ensureBoardPatience(next);
    } catch (e) {
      console.warn("Board patience failed:", e);
    }
    // …and the new club's guest squads: a cup tie against another division's
    // club (or a European opponent) can be its very next match; the old
    // club's guests go back to the store (europeFlow.syncGuests)
    try {
      s = progressEurope(s, { buildTeam: buildIncomingTeam });
    } catch (e) {
      console.warn("Europe update failed:", e);
    }
    return s;
  }
  if (!HOOKED_ACTIONS.has(action.type) || next === state || !next?.playerTeam) return next;
  let s = next;
  // (after a match: only his own cup ties move the cup on, at full time; the
  // rest of the week's results come in when the week advances)
  const cupTie = action.type === gameActions.FINALIZE_MATCHDAY && !!s.matches?.some((m) => m.id === action.payload?.matchId && m.isCup && !m.isPlayoff && !m.isFriendly);
  if (action.type !== gameActions.FINALIZE_MATCHDAY || cupTie) {
    try {
      s = progressCup(s);
    } catch (e) {
      console.warn("Cup update failed:", e);
    }
  }
  // Promotion play-offs once the league is over (manager's club in 3rd–6th)
  try {
    s = progressPlayoffs(s);
  } catch (e) {
    console.warn("Play-off update failed:", e);
  }
  // Other leagues keep pace with the manager's matchday
  if (action.type === gameActions.FINALIZE_MATCHDAY && s.world) {
    try {
      s = { ...s, world: advanceWorld(s.world, s.currentWeek, getSeasonLength(s)) };
    } catch (e) {
      console.warn("World update failed:", e);
    }
  }
  // Super cups (superCupFlow.js): the manager's ties, results, prize money —
  // before progressEurope, which brings in guest squads for their opponents
  try {
    s = require("./superCupFlow").progressSuperCups(s);
  } catch (e) {
    console.warn("Super cup update failed:", e);
  }
  // The manager's European campaign: fixtures, results into the competition, prize money
  try {
    s = progressEurope(s, { buildTeam: buildIncomingTeam });
  } catch (e) {
    console.warn("Europe update failed:", e);
  }
  if (action.type === gameActions.ADVANCE_WEEK) {
    s = endLoans(s); // half-season loans (in and out) that are over
    s = loansOutWeek(s); // loan-list offers by mail, listings that run out (and players loaned abroad)
    try {
      s = salesWeek(s); // transfer-list offers, listings that run out, sell-on clauses (sales.js)
    } catch (e) {
      console.warn("Sales update failed:", e);
    }
    try {
      s = applyNewYear(s, state); // first week of January: everyone a year older (aging.js)
    } catch (e) {
      console.warn("Yearly aging failed:", e);
    }
    try {
      s = autoGraduateWeek(s); // academy kids set to auto-graduate who are now old enough (academyInsights.js)
    } catch (e) {
      console.warn("Academy auto-graduate failed:", e);
    }
    try {
      s = scoutWeek(s); // scouting trip: a week closer, or the report is in
    } catch (e) {
      console.warn("Scouting update failed:", e);
    }
    try {
      s = require("./contracts").contractsWeek(s); // deals ending this summer: the manager decides (contracts.js)
    } catch (e) {
      console.warn("Contracts update failed:", e);
    }
    try {
      s = requestListings(weeklyDynamics(s)); // (transfer requests go on the market: sales.js)
    } catch (e) {
      console.warn("Dynamics update failed:", e);
    }
  }
  if (action.type !== gameActions.INITIALIZE_GAME_WITH_DATA) {
    try {
      s = checkJobSecurity(s); // board review / dismissal at the club's own limits (jobSecurity.js)
    } catch (e) {
      console.warn("Job security check failed:", e);
    }
  }
  // A new career or a new season: the board's limits for it, by mail
  if (action.type === gameActions.INITIALIZE_GAME_WITH_DATA || action.type === gameActions.ADVANCE_SEASON) {
    try {
      s = ensureBoardPatience(s);
    } catch (e) {
      console.warn("Board patience failed:", e);
    }
  }
  // Club trophies on the records of the players who won them (playerTrophies.js)
  if (action.type === gameActions.FINALIZE_MATCHDAY || action.type === gameActions.ADVANCE_WEEK) {
    try {
      s = require("./playerTrophies").awardPlayerTrophies(s);
    } catch (e) {
      console.warn("Player trophies failed:", e);
    }
  }
  try {
    s = syncCareerResults(s);
  } catch (e) {
    console.warn("Career results sync failed:", e);
  }
  return s;
};
