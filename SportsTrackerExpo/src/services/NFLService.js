// NFL API Service for Mobile App
// Uses ESPN NFL endpoints with AsyncStorage persistent caching

import { BaseCacheService } from "./BaseCacheService";

export class NFLService extends BaseCacheService {
  static TEAMS_API_URL =
    "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams";
  static SCOREBOARD_API_URL =
    "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
  static TEAM_COLOR_MAP = {
    ARI: "#97233F",
    "Arizona Cardinals": "#97233F",
    ATL: "#A71930",
    "Atlanta Falcons": "#A71930",
    BAL: "#241773",
    "Baltimore Ravens": "#241773",
    BUF: "#00338D",
    "Buffalo Bills": "#00338D",
    CAR: "#0085CA",
    "Carolina Panthers": "#0085CA",
    CHI: "#0B162A",
    "Chicago Bears": "#0B162A",
    CIN: "#FB4F14",
    "Cincinnati Bengals": "#FB4F14",
    CLE: "#311D00",
    "Cleveland Browns": "#311D00",
    DAL: "#041E42",
    "Dallas Cowboys": "#041E42",
    DEN: "#FB4F14",
    "Denver Broncos": "#FB4F14",
    DET: "#0076B6",
    "Detroit Lions": "#0076B6",
    GB: "#203731",
    "Green Bay Packers": "#203731",
    HOU: "#03202F",
    "Houston Texans": "#03202F",
    IND: "#002C5F",
    "Indianapolis Colts": "#002C5F",
    JAX: "#006778",
    "Jacksonville Jaguars": "#006778",
    KC: "#E31837",
    "Kansas City Chiefs": "#E31837",
    LV: "#000000",
    "Las Vegas Raiders": "#000000",
    LAC: "#0080C6",
    "Los Angeles Chargers": "#0080C6",
    LAR: "#003594",
    "Los Angeles Rams": "#003594",
    MIA: "#008E97",
    "Miami Dolphins": "#008E97",
    MIN: "#4F2683",
    "Minnesota Vikings": "#4F2683",
    NE: "#002244",
    "New England Patriots": "#002244",
    NO: "#D3BC8D",
    "New Orleans Saints": "#D3BC8D",
    NYG: "#0B2265",
    "New York Giants": "#0B2265",
    NYJ: "#125740",
    "New York Jets": "#125740",
    PHI: "#004C54",
    "Philadelphia Eagles": "#004C54",
    PIT: "#FFB612",
    "Pittsburgh Steelers": "#FFB612",
    SF: "#AA0000",
    "San Francisco 49ers": "#AA0000",
    SEA: "#69BE28",
    "Seattle Seahawks": "#69BE28",
    TB: "#D50A0A",
    "Tampa Bay Buccaneers": "#D50A0A",
    TEN: "#4B92DB",
    "Tennessee Titans": "#4B92DB",
    WAS: "#5A1414",
    "Washington Commanders": "#5A1414",
  };

  static getTeamColor(teamOrKey, fallback = "#888888") {
    if (!teamOrKey) return fallback;
    if (typeof teamOrKey === "string") {
      return (
        this.TEAM_COLOR_MAP[teamOrKey] ||
        this.TEAM_COLOR_MAP[teamOrKey.toUpperCase()] ||
        fallback
      );
    }

    const keys = [
      teamOrKey.abbreviation,
      teamOrKey.abbrev,
      teamOrKey.name,
      teamOrKey.teamName,
      teamOrKey.displayName,
      teamOrKey.shortDisplayName,
    ];

    for (const key of keys) {
      if (!key) continue;
      if (this.TEAM_COLOR_MAP[key]) return this.TEAM_COLOR_MAP[key];
      const upper = String(key).toUpperCase();
      if (this.TEAM_COLOR_MAP[upper]) return this.TEAM_COLOR_MAP[upper];
    }

    return fallback;
  }

  // Override to detect NFL live games
  static hasLiveEvents(data) {
    if (!data || !data.events) return false;
    return data.events.some(
      (game) =>
        game.status &&
        (game.status.type?.state === "in" ||
          game.status.type?.completed === false ||
          game.competitions?.[0]?.status?.type?.state === "in"),
    );
  }

  // Override to determine NFL data type
  static getDataType(data) {
    if (!data || !data.events) return "static";

    const hasLive = this.hasLiveEvents(data);
    if (hasLive) return "live";

    const hasScheduled = data.events.some(
      (game) =>
        game.status?.type?.state === "pre" ||
        game.competitions?.[0]?.status?.type?.state === "pre",
    );
    if (hasScheduled) return "scheduled";

    return "finished";
  }

  // Get NFL Position Group (reused from your existing code)
  static getPositionGroup(position) {
    const positionGroups = {
      QB: "QB",
      RB: "RB",
      FB: "RB",
      WR: "WR/TE",
      TE: "WR/TE",
      OT: "OL",
      G: "OL",
      C: "OL",
      OL: "OL",
      DE: "DL/LB",
      DT: "DL/LB",
      LB: "DL/LB",
      OLB: "DL/LB",
      MLB: "DL/LB",
      ILB: "DL/LB",
      CB: "DB",
      S: "DB",
      FS: "DB",
      SS: "DB",
      DB: "DB",
      K: "K/P",
      P: "K/P",
      PK: "K/P",
      LS: "LS",
    };

    return positionGroups[position] || "OTHER";
  }

  // Global team cache to prevent duplicate team API calls
  static teamCache = new Map();

  // Get team data with global caching
  static async getTeamData(teamUrl) {
    if (this.teamCache.has(teamUrl)) {
      return this.teamCache.get(teamUrl);
    }

    try {
      const response = await fetch(this.convertToHttps(teamUrl));
      const teamInfo = await response.json();
      this.teamCache.set(teamUrl, teamInfo);
      return teamInfo;
    } catch (error) {
      console.warn("Error fetching team info:", error);
      return null;
    }
  }

  // Fetch NFL teams
  // Convert any URL to HTTPS (for compatibility)
  static convertToHttps(url) {
    if (typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
  }

  // Fetch NFL teams with caching
  static async getTeams() {
    const cacheKey = "nfl_teams";
    return this.getCachedData(
      cacheKey,
      async () => {
        const response = await fetch(this.TEAMS_API_URL, {
          headers: this.getBrowserHeaders(),
        });
        const data = await response.json();
        return data.sports[0].leagues[0].teams;
      },
      "teams",
    );
  }

  // Fetch NFL scoreboard with smart caching
  static async getScoreboard(startDate = null, endDate = null) {
    const cacheKey = `nfl_scoreboard_${startDate || "today"}_${
      endDate || startDate || "today"
    }`;

    return this.getCachedData(
      cacheKey,
      async () => {
        let url = this.SCOREBOARD_API_URL;

        if (startDate) {
          if (endDate && endDate !== startDate) {
            // Date range format: dates=20250910-20250917
            url += `?dates=${startDate}-${endDate}`;
          } else {
            // Single date format: dates=20250910
            url += `?dates=${startDate}`;
          }
        }
        const response = await fetch(url, {
          headers: this.getBrowserHeaders(),
        });
        const data = await response.json();
        return data;
      },
      "scoreboard",
    );
  }

  // Fetch game details with caching
  static async getGameDetails(gameId) {
    const cacheKey = `nfl_gameDetails_${gameId}`;

    return this.getCachedData(
      cacheKey,
      async () => {
        const url = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${gameId}`;
        const response = await fetch(url, {
          headers: this.getBrowserHeaders(),
        });
        const data = await response.json();
        return data;
      },
      "game_details",
    );
  }

  // Get boxscore data for team stats - use cached game details to avoid duplicate API call
  static async getBoxScore(gameId) {
    const gameDetails = await this.getGameDetails(gameId);
    return gameDetails.boxscore || null;
  }

  // Get leaders data - use cached game details to avoid duplicate API call
  static async getLeaders(gameId) {
    const gameDetails = await this.getGameDetails(gameId);
    return gameDetails.leaders || null;
  }

  // Get position stats for card (simplified version of your existing function)
  static getPositionStatsForCard(
    positionGroup,
    boxScoreData,
    playerName,
    preferredStatCategory = null,
  ) {
    if (!boxScoreData || !boxScoreData.gamepackageJSON?.boxscore?.players) {
      return [];
    }

    const players = boxScoreData.gamepackageJSON.boxscore.players;
    let playerStats = {};

    // Search for player in box score data
    for (const team of players) {
      for (const statCategory of team.statistics || []) {
        for (const athlete of statCategory.athletes || []) {
          const athleteName = athlete.athlete?.displayName || "";

          if (athleteName === playerName) {
            const stats = athlete.stats || [];
            for (let i = 0; i < stats.length; i++) {
              const statName = statCategory.labels?.[i];
              if (statName) {
                playerStats[statName] = stats[i];
              }
            }
            break;
          }
        }
      }
    }

    return Object.entries(playerStats).map(([key, value]) => ({
      name: key,
      value: value,
    }));
  }

  // Format team data for mobile display
  static formatTeamForMobile(team) {
    return {
      id: team.team.id,
      displayName: team.team.displayName,
      shortDisplayName: team.team.shortDisplayName,
      abbreviation: team.team.abbreviation,
      logo: this.convertToHttps(team.team.logo),
      color: team.team.color,
      alternateColor: team.team.alternateColor,
      record: team.team.record?.items?.[0]?.summary || "0-0",
    };
  }

  // Format game data for mobile display
  static formatGameForMobile(game) {
    const competition = game.competitions[0];
    const homeTeam = competition.competitors.find((c) => c.homeAway === "home");
    const awayTeam = competition.competitors.find((c) => c.homeAway === "away");

    // Format status for better display
    let formattedStatus = game.status.type.description;
    if (game.status.type.description === "Halftime") {
      formattedStatus = "Halftime";
    } else if (
      game.status.period &&
      game.status.period > 0 &&
      !game.status.type.completed
    ) {
      // Game is in progress, show quarter information
      const quarters = [
        "1st Quarter",
        "2nd Quarter",
        "3rd Quarter",
        "4th Quarter",
      ];
      if (game.status.period <= 4) {
        formattedStatus = quarters[game.status.period - 1];
      } else {
        formattedStatus = `Overtime ${game.status.period - 4}`;
      }
    }

    // Get situation data if available
    const situation = competition.situation;
    let formattedSituation = null;
    if (situation) {
      // Format possession text like web version
      let possessionText = situation.possessionText || "";
      if (situation.possession) {
        if (situation.possession === homeTeam.id) {
          possessionText = possessionText + " ▶";
        } else if (situation.possession === awayTeam.id) {
          possessionText = "◀ " + possessionText;
        }
      }

      formattedSituation = {
        possession: situation.possession,
        possessionText: possessionText,
        down: situation.down,
        distance: situation.distance,
        yardLine: situation.yardLine,
        shortDownDistanceText: situation.shortDownDistanceText,
        downDistanceText: situation.downDistanceText,
        isRedZone: situation.isRedZone,
      };
    }

    return {
      id: game.id,
      status: formattedStatus,
      gameStatus:
        game.status.type.state === "in" ? "in" : game.status.type.state,
      displayClock: game.status.displayClock,
      period: game.status.period,
      isCompleted: game.status.type.completed,
      season: game.season,
      notes: game.competitions?.[0]?.notes?.[0]?.headline || "",
      situation: formattedSituation,
      homeTeam: {
        id: homeTeam.id,
        displayName: homeTeam.team.displayName,
        abbreviation: homeTeam.team.abbreviation,
        logo: this.convertToHttps(homeTeam.team.logo),
        score: homeTeam.score,
        record: homeTeam.records?.[0]?.summary || "0-0",
        color: homeTeam.team.color,
        alternateColor: homeTeam.team.alternateColor,
      },
      awayTeam: {
        id: awayTeam.id,
        displayName: awayTeam.team.displayName,
        abbreviation: awayTeam.team.abbreviation,
        logo: this.convertToHttps(awayTeam.team.logo),
        score: awayTeam.score,
        record: awayTeam.records?.[0]?.summary || "0-0",
        color: awayTeam.team.color,
        alternateColor: awayTeam.team.alternateColor,
      },
      venue: competition.venue?.fullName || "",
      date: new Date(game.date),
      broadcasts: competition.broadcasts?.[0]?.names || [],
      broadcast: competition.broadcasts?.[0]?.names?.join(", ") || "",
    };
  }

  // Get drives for a specific game (optimized version with caching)
  static async getDrives(gameId) {
    const cacheKey = `drives_${gameId}`;

    return this.getCachedData(cacheKey, async () => {
      const drivesUrl = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${gameId}/competitions/${gameId}/drives?lang=en&region=us&limit=50`;

      const response = await fetch(this.convertToHttps(drivesUrl), {
        headers: this.getBrowserHeaders(),
      });
      const drivesData = await response.json();

      const drives = drivesData.items || [];

      // Cache for team data to avoid redundant fetches within the same request
      const teamCache = new Map();

      // For performance optimization, distinguish between recent drives that need plays data
      // and older drives that only need team info (for FavoritesScreen and general use)
      const isLiveUpdate = drives.length > 5;
      const recentDriveCount = 2; // Only fetch plays for the most recent 2 drives

      // Process all drives in batches to get team information for all drives
      const batchSize = 10; // Process 10 drives at a time
      const detailedDrives = [];

      for (let i = 0; i < drives.length; i += batchSize) {
        const batch = drives.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(async (drive, driveIndex) => {
            try {
              // Get team information (always fetch for all drives to show proper team names)
              let teamInfo = null;
              if (drive.team && drive.team.$ref) {
                const teamUrl = drive.team.$ref;
                if (teamCache.has(teamUrl)) {
                  teamInfo = teamCache.get(teamUrl);
                } else {
                  try {
                    const teamResponse = await fetch(
                      this.convertToHttps(teamUrl),
                    );
                    teamInfo = await teamResponse.json();
                    teamCache.set(teamUrl, teamInfo);
                  } catch (error) {
                    console.warn("Error fetching team info:", error);
                  }
                }
              }

              // Only fetch plays data for recent drives or if not a live update (optimized for performance)
              let playsData = [];
              const actualDriveIndex = i + driveIndex; // Actual position in the full drives array
              const driveIndexFromEnd = drives.length - actualDriveIndex - 1; // Distance from the end
              const shouldFetchPlays =
                !isLiveUpdate || driveIndexFromEnd < recentDriveCount;

              console.log(
                `Drive ${actualDriveIndex + 1}/${
                  drives.length
                }: indexFromEnd=${driveIndexFromEnd}, shouldFetch=${shouldFetchPlays}, isLiveUpdate=${isLiveUpdate}`,
              );

              const playsRef = drive.plays?.$ref || drive.plays?.href;
              if (shouldFetchPlays && playsRef) {
                try {
                  console.log(
                    `Fetching plays for drive ${
                      actualDriveIndex + 1
                    } during initial load`,
                  );
                  const playsResponse = await fetch(
                    this.convertToHttps(playsRef),
                  );
                  const playsResult = await playsResponse.json();
                  playsData = playsResult.items || [];
                  console.log(
                    `Loaded ${playsData.length} plays for drive ${
                      actualDriveIndex + 1
                    }`,
                  );
                } catch (error) {
                  console.warn("Error fetching plays for drive:", error);
                }
              } else {
                console.log(
                  `Skipping plays for drive ${
                    actualDriveIndex + 1
                  } (will load on demand). PlaysRef: ${playsRef}, shouldFetch: ${shouldFetchPlays}`,
                );
              }

              return {
                ...drive,
                team: teamInfo
                  ? {
                      ...teamInfo,
                      logo:
                        teamInfo.logos?.[1]?.href || teamInfo.logos?.[0]?.href,
                    }
                  : null,
                plays: playsData,
                hasPlaysData: shouldFetchPlays, // Flag to indicate if plays were fetched
              };
            } catch (error) {
              console.error("Error processing drive:", error);
              return {
                ...drive,
                team: null,
                plays: [],
                hasPlaysData: false,
              };
            }
          }),
        );

        detailedDrives.push(...batchResults);
      }

      return detailedDrives;
    });
  }

  // Get drives for game details screen with complete data (all drives, all plays)
  static async getDrivesComplete(gameId) {
    const cacheKey = `drives_complete_${gameId}`;

    return this.getCachedData(cacheKey, async () => {
      const drivesUrl = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${gameId}/competitions/${gameId}/drives?lang=en&region=us&limit=50`;

      const response = await fetch(this.convertToHttps(drivesUrl));
      const drivesData = await response.json();

      const drives = drivesData.items || [];

      // Process all drives in batches to get team information
      const batchSize = 10; // Process 10 drives at a time
      const detailedDrives = [];

      for (let i = 0; i < drives.length; i += batchSize) {
        const batch = drives.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(async (drive, driveIndex) => {
            try {
              // Get team information using global cache to prevent duplicate API calls
              let teamInfo = null;
              if (drive.team && drive.team.$ref) {
                teamInfo = await this.getTeamData(drive.team.$ref);
              }

              // Resolve endTeam if different from team (e.g., turnovers)
              let endTeamInfo = null;
              if (drive.endTeam && drive.endTeam.$ref) {
                endTeamInfo = await this.getTeamData(drive.endTeam.$ref);
              }

              // Use the inline plays data that's already included in the drives response
              // No need to make additional API calls - the plays.items array is already there!
              let playsData = [];
              const actualDriveIndex = i + driveIndex;

              if (drive.plays && drive.plays.items) {
                playsData = drive.plays.items;
                console.log(
                  `[Complete] Drive ${actualDriveIndex + 1}/${
                    drives.length
                  }: Using inline plays data (${playsData.length} plays)`,
                );
              } else {
                console.log(
                  `[Complete] Drive ${actualDriveIndex + 1}/${
                    drives.length
                  }: No inline plays data available`,
                );
              }

              // Resolve play-level team $refs to full team data
              const resolvedPlays = playsData.map((play) => {
                if (play.team && play.team.$ref) {
                  // Extract team ID from $ref URL
                  const match = play.team.$ref.match(/\/teams\/(\d+)/);
                  if (match) {
                    const teamId = match[1];
                    // Match against the drive's team or endTeam
                    if (teamInfo && String(teamInfo.id) === teamId) {
                      return { ...play, team: { ...teamInfo, logo: teamInfo.logos?.[1]?.href || teamInfo.logos?.[0]?.href } };
                    }
                    if (endTeamInfo && String(endTeamInfo.id) === teamId) {
                      return { ...play, team: { ...endTeamInfo, logo: endTeamInfo.logos?.[1]?.href || endTeamInfo.logos?.[0]?.href } };
                    }
                  }
                }
                return play;
              });

              return {
                ...drive,
                team: teamInfo
                  ? {
                      ...teamInfo,
                      logo:
                        teamInfo.logos?.[1]?.href || teamInfo.logos?.[0]?.href,
                    }
                  : null,
                endTeam: endTeamInfo
                  ? {
                      ...endTeamInfo,
                      logo:
                        endTeamInfo.logos?.[1]?.href || endTeamInfo.logos?.[0]?.href,
                    }
                  : null,
                plays: resolvedPlays,
                hasPlaysData: resolvedPlays.length > 0,
              };
            } catch (error) {
              console.error("Error processing drive:", error);
              return {
                ...drive,
                team: null,
                plays: [],
                hasPlaysData: false,
              };
            }
          }),
        );

        detailedDrives.push(...batchResults);
      }

      return detailedDrives;
    });
  }

  // Get plays for a specific drive (fetch on demand)
  static async getDrivePlays(drive) {
    try {
      // Check if drive has plays reference
      const playsRef = drive.plays?.$ref || drive.plays?.href;
      if (!playsRef) {
        console.warn("No plays reference found for drive:", drive.id);
        console.log("Drive object structure:", JSON.stringify(drive, null, 2));
        return [];
      }

      console.log("Fetching plays for drive:", drive.id, "from URL:", playsRef);
      const playsResponse = await fetch(this.convertToHttps(playsRef));

      if (!playsResponse.ok) {
        console.error("Failed to fetch plays, status:", playsResponse.status);
        return [];
      }

      const playsResult = await playsResponse.json();
      const plays = playsResult.items || [];
      console.log(
        "Successfully fetched",
        plays.length,
        "plays for drive:",
        drive.id,
      );
      return plays;
    } catch (error) {
      console.error("Error fetching drive plays:", error);
      return [];
    }
  }

  // Get detailed player statistics
  static async getPlayerStats(playerId) {
    try {
      const currentYear = new Date().getFullYear();
      const previousYear = currentYear - 1;

      // Helper function to try fetching stats
      const tryFetchStats = async (year, type) => {
        const url = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/${year}/types/${type}/athletes/${playerId}/statistics?lang=en&region=us`;

        const response = await fetch(this.convertToHttps(url));

        if (response.ok) {
          const data = await response.json();

          // Check if the response contains the error message about no stats found
          if (
            data.error &&
            data.error.code === 404 &&
            data.error.message === "No stats found."
          ) {
            return null;
          } else if (
            data.splits &&
            data.splits.categories &&
            data.splits.categories.length > 0
          ) {
            return data;
          }
        } else if (response.status === 404) {
          return null;
        }
        return null;
      };

      // Try current year, types/2 first
      let data = await tryFetchStats(currentYear, 2);
      if (data) return data;

      // Try current year, types/1
      data = await tryFetchStats(currentYear, 1);
      if (data) return data;

      // Try previous year, types/2
      data = await tryFetchStats(previousYear, 2);
      if (data) return data;

      // Try previous year, types/1
      data = await tryFetchStats(previousYear, 1);
      if (data) return data;
      return null;
    } catch (error) {
      console.error("Error fetching player stats:", error);
      throw error;
    }
  }

  // Get player stats for a specific game (from box score)
  static async getPlayerGameStats(gameId, playerId) {
    try {
      const url = `https://cdn.espn.com/core/nfl/boxscore?xhr=1&gameId=${gameId}`;

      const response = await fetch(this.convertToHttps(url));
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const gameData = await response.json();

      // Use the exact same structure as team-page.js
      const players = gameData.gamepackageJSON?.boxscore?.players || [];

      if (players.length === 0) {
        return null;
      }

      // Find the player in the game stats
      let playerStats = {};
      let foundPlayer = false;

      for (const team of players) {
        if (!team.statistics || team.statistics.length === 0) continue;

        // Search through all statistics categories for this team
        for (const statCategory of team.statistics) {
          const athletes = statCategory.athletes || [];

          // Try different ID matching approaches
          const foundPlayerInCategory = athletes.find(
            (athlete) =>
              athlete.athlete.id === playerId.toString() ||
              athlete.athlete.id === playerId,
          );

          if (foundPlayerInCategory) {
            foundPlayer = true;
            playerStats[statCategory.name] = {
              name: statCategory.name,
              displayName: statCategory.displayName || statCategory.name,
              stats: foundPlayerInCategory.stats || [],
            };
          }
        }

        if (foundPlayer) break;
      }

      if (!foundPlayer) {
        return null;
      }

      // Convert to the format expected by the mobile app
      const formattedStats = {
        splits: {
          categories: Object.values(playerStats).map((category) => ({
            name: category.name,
            displayName: category.displayName,
            stats: category.stats.map((statValue, index) => {
              // Map common stat names based on category and index
              let statName = `Stat ${index + 1}`;
              let displayName = statName;

              if (category.name === "passing") {
                const passingStats = [
                  "C/ATT",
                  "Passing Yards",
                  "Avg",
                  "Passing TDs",
                  "INTs",
                  "Sacks",
                  "QBR",
                  "Rating",
                ];
                displayName = passingStats[index] || statName;
              } else if (category.name === "rushing") {
                const rushingStats = [
                  "Attempts",
                  "Rushing Yards",
                  "Avg",
                  "Rushing TDs",
                  "Long",
                ];
                displayName = rushingStats[index] || statName;
              } else if (category.name === "receiving") {
                const receivingStats = [
                  "Receptions",
                  "Receiving Yards",
                  "Avg",
                  "Receiving TDs",
                  "Long",
                  "Targets",
                ];
                displayName = receivingStats[index] || statName;
              } else if (category.name === "defensive") {
                const defensiveStats = [
                  "Tackles",
                  "Solo",
                  "Sacks",
                  "TFL",
                  "QB Hits",
                  "PD",
                ];
                displayName = defensiveStats[index] || statName;
              }

              return {
                name: statName,
                displayName: displayName,
                value: statValue,
                displayValue: statValue.toString(),
              };
            }),
          })),
        },
      };

      return formattedStats;
    } catch (error) {
      console.error("Error fetching player game stats:", error);
      throw error;
    }
  }

  // Get current game situation (possession, down, distance, field position) - use cached game details
  static async getGameSituation(gameId, gameDate = null) {
    try {
      // Use cached game details instead of making another API call
      const gameDetails = await this.getGameDetails(gameId);

      // Extract game situation from cached summary data
      const event = gameDetails.header || gameDetails;
      if (event && event.competitions && event.competitions[0]) {
        return this.extractGameSituation({
          ...event,
          competitions: event.competitions,
        });
      }

      return null;
    } catch (error) {
      console.error("Error getting game situation:", error);
      return null;
    }
  }

  // Extract game situation from a game object (helper method)
  static extractGameSituation(selectedGame) {
    // Get situation data from the game (like web version)
    const situation = selectedGame.competitions?.[0]?.situation;
    if (situation) {
      // Calculate proper ball position for field display
      // ESPN yardLine is from 0-100, where 0 is one team's goal line and 100 is the other
      let ballPosition =
        situation.yardLine !== undefined && situation.yardLine !== null
          ? situation.yardLine
          : null;

      // Only return data if we have valid down and distance info
      if (
        situation.down &&
        situation.down > 0 &&
        situation.distance !== undefined
      ) {
        return {
          possession: situation.possession,
          possessionText: situation.possessionText,
          down: situation.down,
          distance: situation.distance,
          yardLine: ballPosition,
          shortDownDistanceText: situation.shortDownDistanceText,
          downDistanceText: situation.downDistanceText,
          isRedZone: situation.isRedZone,
          timeouts: {
            home: situation.homeTimeouts,
            away: situation.awayTimeouts,
          },
        };
      }
    }
    // If no situation but game found, return basic info
    return {
      possession: null,
      down: null,
      distance: null,
      yardLine: 50,
      possessionText: null,
    };
  }

  // Get game summary data
  static async getSummary(gameId) {
    // Reuse cached game details so we don't fetch the same summary URL twice
    try {
      const details = await this.getGameDetails(gameId);
      return {
        recap: details?.recap || null,
        news: details?.news || null,
        highlights: details?.highlights || null,
        articles: details?.articles || null,
        winprobability: details?.winprobability || null,
        pickcenter: details?.pickcenter || null,
      };
    } catch (err) {
      console.error("Error in getSummary (using getGameDetails):", err);
      return {
        recap: null,
        news: null,
        highlights: null,
        articles: null,
        winprobability: null,
        pickcenter: null,
      };
    }
  }

  // Get play-by-play data
  static async getPlays(gameId) {
    // Build plays from the cached game details so we avoid duplicate network
    // requests to the same summary endpoint under different cache keys.
    try {
      const details = await this.getGameDetails(gameId);

      let plays = [];

      if (details?.gamepackageJSON?.drives) {
        details.gamepackageJSON.drives.forEach((drive) => {
          if (drive.plays) plays.push(...drive.plays);
        });
      }

      if (plays.length === 0 && details?.drives) {
        details.drives.forEach((drive) => {
          if (drive.plays && Array.isArray(drive.plays))
            plays.push(...drive.plays);
        });
      }

      return plays.sort((a, b) => {
        const seqA = parseInt(a.sequenceNumber) || 0;
        const seqB = parseInt(b.sequenceNumber) || 0;
        return seqA - seqB;
      });
    } catch (err) {
      console.error("Error in getPlays (using getGameDetails):", err);
      return [];
    }
  }

  // Cached fetch for play probability JSON blobs referenced by plays/drives.
  static async getProbability(probabilityRef) {
    if (!probabilityRef) return null;
    const cacheKey = `prob_${encodeURIComponent(probabilityRef)}`;

    return this.getCachedData(
      cacheKey,
      async () => {
        try {
          const response = await fetch(this.convertToHttps(probabilityRef));
          if (!response.ok) return null;
          return await response.json();
        } catch (err) {
          console.error("Error fetching probability:", err);
          return null;
        }
      },
      "probability",
    );
  }

  static clearCache() {
    return super.clearCache();
  }

  // Fetch NFL standings
  static async getStandings() {
    const cacheKey = "nfl_standings";
    return this.getCachedData(
      cacheKey,
      async () => {
        const response = await fetch(
          "https://cdn.espn.com/core/nfl/standings?xhr=1",
        );
        const data = await response.json();
        return data;
      },
      "standings",
    );
  }

  // Format NFL standings data for mobile (mirrors NBAService.formatStandingsForMobile)
  static formatStandingsForMobile(standingsData) {
    try {
      const groups = standingsData?.content?.standings?.groups || [];
      const formatted = {};

      groups.forEach((group) => {
        const confName = group.name; // "American Football Conference" or "National Football Conference"
        formatted[confName] = {};

        // NFL has nested groups for divisions
        if (group.groups && group.groups.length > 0) {
          group.groups.forEach((division) => {
            const divName = division.name || "teams";
            const entries = division.standings?.entries || [];
            formatted[confName][divName] = entries.map((entry) => ({
              team: {
                id: entry.team?.id,
                displayName: entry.team?.displayName || "",
                shortDisplayName: entry.team?.shortDisplayName || "",
                abbreviation: entry.team?.abbreviation || "",
                logo: this.convertToHttps(entry.team?.logos?.[0]?.href),
                color: entry.team?.color,
                alternateColor: entry.team?.alternateColor,
                seed: entry.team?.seed,
                clincher: entry.team?.clincher || null,
              },
              stats: Array.isArray(entry.stats)
                ? entry.stats.reduce((acc, stat) => {
                    acc[stat.name] = stat.displayValue;
                    return acc;
                  }, {})
                : entry.stats || {},
            }));
          });
        } else {
          // Flat group fallback
          const entries = group.standings?.entries || [];
          formatted[confName]["teams"] = entries.map((entry) => ({
            team: {
              id: entry.team?.id,
              displayName: entry.team?.displayName || "",
              shortDisplayName: entry.team?.shortDisplayName || "",
              abbreviation: entry.team?.abbreviation || "",
              logo: this.convertToHttps(entry.team?.logos?.[0]?.href),
              color: entry.team?.color,
              alternateColor: entry.team?.alternateColor,
              seed: entry.team?.seed,
              clincher: entry.team?.clincher || null,
            },
            stats: Array.isArray(entry.stats)
              ? entry.stats.reduce((acc, stat) => {
                  acc[stat.name] = stat.displayValue;
                  return acc;
                }, {})
              : entry.stats || {},
          }));
        }
      });

      return formatted;
    } catch (error) {
      console.error("Error formatting NFL standings:", error);
      return {};
    }
  }
}
