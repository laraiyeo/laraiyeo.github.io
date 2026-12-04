// Function to determine if we're in the Summer League period
function isSummerLeague() {
  const now = new Date();
  const year = now.getFullYear();
  const summerStart = new Date(year, 6, 10); // July 10 (month is 0-indexed)
  const summerEnd = new Date(year, 6, 21); // July 21

  return now >= summerStart && now <= summerEnd;
}

// Function to get the appropriate league identifier
function getLeagueIdentifier() {
  return isSummerLeague() ? "nba-summer-las-vegas" : "nba";
}

function getTeamsApiUrl() {
  return `https://site.api.espn.com/apis/site/v2/sports/basketball/${getLeagueIdentifier()}/teams`;
}

// Fetch a URL as text, falling back to the r.jina.ai proxy when the direct
// request is blocked (e.g. CORS). Returns the raw JSON text.
async function fetchJsonText(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.text();
  } catch (e) {
    const res = await fetch("https://r.jina.ai/" + url);
    const text = await res.text();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    return start !== -1 && end !== -1 ? text.slice(start, end + 1) : text;
  }
}

// Teams list is static — fetch it once and reuse it for the life of the page.
let teamsCache = null;
async function fetchTeamsJson() {
  if (teamsCache) return teamsCache;
  teamsCache = JSON.parse(await fetchJsonText(getTeamsApiUrl()));
  return teamsCache;
}

function getAdjustedDateForNBA() {
  const now = new Date();
  const estNow = new Date(
    now.toLocaleString("en-US", { timeZone: "America/New_York" }),
  );
  if (estNow.getHours() < 2) {
    estNow.setDate(estNow.getDate() - 1);
  }
  const adjustedDate =
    estNow.getFullYear() +
    String(estNow.getMonth() + 1).padStart(2, "0") +
    String(estNow.getDate()).padStart(2, "0");
  return adjustedDate;
}

function adjustTeamShortName(shortName) {
  if (shortName === "Timberwolves") return "T. Wolves";
  if (shortName === "Trail Blazers") return "T. Blazers";
  return shortName;
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0;
  }
  return hash;
}

let lastScheduleHash = null;

// Convert hex color to rgba with opacity
function hexToRgba(hex, opacity) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

// Darken a hex color for gradient transitions
function darkenColor(hex, amount) {
  amount = amount || 35;
  const r = Math.max(0, parseInt(hex.slice(1, 3), 16) - amount);
  const g = Math.max(0, parseInt(hex.slice(3, 5), 16) - amount);
  const b = Math.max(0, parseInt(hex.slice(5, 7), 16) - amount);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

// Build team-color gradient CSS string
function getTeamGradientStr(
  leftColor,
  rightColor,
  customBgColor,
  opacity,
  dir,
) {
  const alpha = opacity / 100;
  const darkerLeft = darkenColor(leftColor);
  const darkerRight = darkenColor(rightColor);
  const leftRgba = hexToRgba(leftColor, alpha);
  const darkerLeftRgba = hexToRgba(darkerLeft, alpha);
  const darkerRightRgba = hexToRgba(darkerRight, alpha);
  const rightRgba = hexToRgba(rightColor, alpha);
  const direction = !dir ? "to right" : "to top";
  return `linear-gradient(${direction}, ${leftRgba}, ${darkerLeftRgba}, ${customBgColor}, ${darkerRightRgba}, ${rightRgba})`;
}

// Get gradient style + text color as data-attrs-friendly string for inline use
function getGradientStyleAttrs(awayColor, homeColor, dir) {
  var styles =
    typeof window !== "undefined" && window.getCustomStyles
      ? window.getCustomStyles()
      : {
          backgroundColor: "#000000",
          backgroundOpacity: 100,
          textColor: "#ffffff",
        };

  var gradient = getTeamGradientStr(
    awayColor,
    homeColor,
    styles.backgroundColor,
    styles.backgroundOpacity,
    dir,
  );

  var dirAttr = dir ? ' data-dir="1"' : "";

return (
  `style="background:${gradient};` +
  `color:${styles.textColor};` +
  `border-${dir ? 'bottom' : 'left'}:1px solid ${awayColor};` +
  `border-${dir ? 'top' : 'right'}:1px solid ${homeColor};"` +
  ` data-away-color="${awayColor}"` +
  ` data-home-color="${homeColor}"` +
  dirAttr
);
}

async function buildGameCard(game, team) {
  const logoUrl =
    team?.logos?.find((logo) =>
      logo.rel.includes("primary_logo_on_primary_color"),
    )?.href ||
    `https://a.espncdn.com/i/teamlogos/nba/500-dark/scoreboard/${team.abbreviation}.png`;

  function getOrdinalSuffix(num) {
    if (num % 100 >= 11 && num % 100 <= 13) return `${num}th`;
    switch (num % 10) {
      case 1:
        return `${num}st`;
      case 2:
        return `${num}nd`;
      case 3:
        return `${num}rd`;
      default:
        return `${num}th`;
    }
  }

  const currentPeriod = game?.competitions[0]?.status?.period
    ? `${getOrdinalSuffix(game.competitions[0].status.period)} Quarter`
    : "Unknown Period";

  if (game && game.status.type.description === "Scheduled") {
    const startTime = new Date(game.date).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    const headline =
      game.competitions[0].notes?.find((note) => note.type === "event")
        ?.headline || "";

    const homeTeam =
      game.competitions[0].competitors.find((c) => c.homeAway === "home")
        ?.team || {};
    const awayTeam =
      game.competitions[0].competitors.find((c) => c.homeAway === "away")
        ?.team || {};
    const slug = game.season?.slug || "regular-season";

    const homeTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "home")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "home")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "away")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "away")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamShortName = adjustTeamShortName(
      awayTeam.shortDisplayName || "Unknown",
    );
    const homeTeamShortName = adjustTeamShortName(
      homeTeam.shortDisplayName || "Unknown",
    );

    const awayColor = awayTeam.color ? "#" + awayTeam.color : "#000000";
    const homeColor = homeTeam.color ? "#" + homeTeam.color : "#000000";

    return `
      <div class="game-card scheduled-game-card" ${getGradientStyleAttrs(awayColor, homeColor)}>
        <div class="game-headline">${headline}</div>
        <div class="game-content">
          <div class="team away-team">
            <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${awayTeam.abbreviation}.png&w=200&h=200" alt="${awayTeam.displayName || "Unknown"}" class="card-team-logo">
            <div class="card-team-name">${awayTeamShortName}</div>
            <div class="card-team-record">${awayTeamRecord}</div>
          </div>
          <div class="game-info">
            <div class="game-status">Scheduled</div>
            <div class="game-time">${startTime}</div>
          </div>
          <div class="team home-team">
            <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${homeTeam.abbreviation}.png&w=200&h=200" alt="${homeTeam.displayName || "Unknown"}" class="card-team-logo">
            <div class="card-team-name">${homeTeamShortName}</div>
            <div class="card-team-record">${homeTeamRecord}</div>
          </div>
        </div>
      </div>
    `;
  } else if (game && game.status.type.description === "Final") {
    const headline =
      game.competitions[0].notes?.find((note) => note.type === "event")
        ?.headline || "";

    const homeTeam = game.competitions[0].competitors.find(
      (c) => c.homeAway === "home",
    )?.team;
    const awayTeam = game.competitions[0].competitors.find(
      (c) => c.homeAway === "away",
    )?.team;
    const homeTeamScore =
      game.competitions[0].competitors.find((c) => c.homeAway === "home")
        ?.score || "0";
    const awayTeamScore =
      game.competitions[0].competitors.find((c) => c.homeAway === "away")
        ?.score || "0";
    const slug = game.season?.slug || "regular-season";

    const homeTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "home")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "home")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "away")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "away")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamShortName = adjustTeamShortName(
      awayTeam?.shortDisplayName || "Unknown",
    );
    const homeTeamShortName = adjustTeamShortName(
      homeTeam?.shortDisplayName || "Unknown",
    );

    const awayColorFinal = awayTeam?.color ? "#" + awayTeam.color : "#000000";
    const homeColorFinal = homeTeam?.color ? "#" + homeTeam.color : "#000000";

    const awayLoss =
      parseInt(awayTeamScore) < parseInt(homeTeamScore) ? true : false;
    const homeLoss =
      parseInt(homeTeamScore) < parseInt(awayTeamScore) ? true : false;

    return `
      <div class="game-card final-game-card" ${getGradientStyleAttrs(awayColorFinal, homeColorFinal)}>
        <div class="game-headline">${headline}</div>
        <div class="game-content">
          <div class="team away-team">
            <div class="card-score-cell">
              <span class="card-score${awayLoss ? "-loss" : ""}">${awayTeamScore}</span>
              <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${awayTeam.abbreviation}.png&w=200&h=200" alt="${awayTeam?.displayName || "Unknown"}" class="card-score-logo">
            </div>
            <div class="card-team-name${awayLoss ? "-loss" : ""}">${awayTeamShortName}</div>
            <div class="card-team-record">${awayTeamRecord}</div>
          </div>
          <div class="game-info">
            <div class="line"></div>
            <div class="game-status">Final</div>
          </div>
          <div class="team home-team">
            <div class="card-score-cell">
              <span class="card-score${homeLoss ? "-loss" : ""}">${homeTeamScore}</span>
              <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${homeTeam.abbreviation}.png&w=200&h=200" alt="${homeTeam?.displayName || "Unknown"}" class="card-score-logo">
            </div>
            <div class="card-team-name${homeLoss ? "-loss" : ""}">${homeTeamShortName}</div>
            <div class="card-team-record">${homeTeamRecord}</div>
          </div>
        </div>
      </div>
    `;
  } else if (
    game &&
    (game.status.type.description === "In Progress" ||
      game.status.type.description === "Halftime" ||
      game.status.type.description === "End of Period")
  ) {
    const headline =
      game.competitions[0].notes?.find((note) => note.type === "event")
        ?.headline || "";

    const homeTeam = game.competitions[0].competitors.find(
      (c) => c.homeAway === "home",
    )?.team;
    const awayTeam = game.competitions[0].competitors.find(
      (c) => c.homeAway === "away",
    )?.team;
    const homeTeamScore =
      game.competitions[0].competitors.find((c) => c.homeAway === "home")
        ?.score || "0";
    const awayTeamScore =
      game.competitions[0].competitors.find((c) => c.homeAway === "away")
        ?.score || "0";
    const slug = game.season?.slug || "regular-season";

    const homeTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "home")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "home")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamRecord =
      slug === "post-season"
        ? game.competitions[0].competitors.find((c) => c.homeAway === "away")
            ?.record || "0-0"
        : game.competitions[0].competitors
            .find((c) => c.homeAway === "away")
            ?.records?.find((r) => r.type === "total")?.summary || "0-0";

    const awayTeamShortName = adjustTeamShortName(
      awayTeam?.shortDisplayName || "Unknown",
    );
    const homeTeamShortName = adjustTeamShortName(
      homeTeam?.shortDisplayName || "Unknown",
    );

    const clockTime = game?.competitions[0]?.status?.displayClock;
    const isHalftime =
      game?.competitions[0]?.status?.type?.description === "Halftime";
    const isEndOfPeriod =
      game?.competitions[0]?.status?.type?.description === "End of Period";
    const periodDescription = isHalftime
      ? "Halftime"
      : isEndOfPeriod
        ? `End of ${currentPeriod}`
        : currentPeriod;

    const awayColorLive = awayTeam?.color ? "#" + awayTeam.color : "#000000";
    const homeColorLive = homeTeam?.color ? "#" + homeTeam.color : "#000000";

    return `
      <div class="game-card in-progress-game-card" ${getGradientStyleAttrs(awayColorLive, homeColorLive)}>
        <div class="game-headline">${headline}</div>
        <div class="game-content">
          <div class="team away-team">
            <div class="card-score-cell">
              <span class="card-score">${awayTeamScore}</span>
              <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${awayTeam.abbreviation}.png&w=200&h=200" alt="${awayTeam?.displayName || "Unknown"}" class="card-score-logo">
            </div>
            <div class="card-team-name">${awayTeamShortName}</div>
            <div class="card-team-record">${awayTeamRecord}</div>
          </div>
          <div class="game-info">
            <div class="line"></div>
            ${isHalftime || isEndOfPeriod ? "" : `<div class="game-status">${clockTime}</div>`}
            <div class="game-period" style="margin-top:${isHalftime || isEndOfPeriod ? "0" : "-20px"};">${periodDescription}</div>
          </div>
          <div class="team home-team">
            <div class="card-score-cell">
              <span class="card-score">${homeTeamScore}</span>
              <img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/${homeTeam.abbreviation}.png&w=200&h=200" alt="${homeTeam?.displayName || "Unknown"}" class="card-score-logo">
            </div>
            <div class="card-team-name">${homeTeamShortName}</div>
            <div class="card-team-record">${homeTeamRecord}</div>
          </div>
        </div>
      </div>
    `;
  } else {
    const teamColorForNoGame = team?.color ? "#" + team.color : "#000000";
    const dir = true;
    return `
      <div class="game-card no-game-card" ${getGradientStyleAttrs("#000000", teamColorForNoGame, dir)}>
        <img src="${logoUrl}" alt="${team?.displayName || "Unknown"} logo" class="card-team-logo">
        <div class="no-game-text">No game scheduled <br> for today</div>
      </div>
    `;
  }
}

async function fetchAndDisplayTeams() {
  try {
    const adjustedDate = getAdjustedDateForNBA();
    const leagueId = getLeagueIdentifier();
    const SCOREBOARD_API_URL = `https://site.api.espn.com/apis/site/v2/sports/basketball/${leagueId}/scoreboard?dates=${adjustedDate}`;

    const data = await fetchTeamsJson();

    const teams = data.sports[0].leagues[0].teams.map(
      (teamData) => teamData.team,
    );

    // Remove duplicate teams (filter by team ID to ensure uniqueness)
    const uniqueTeams = teams.filter(
      (team, index, self) => index === self.findIndex((t) => t.id === team.id),
    );

    const scoreboardText = await fetchJsonText(SCOREBOARD_API_URL);
    const newHash = hashString(scoreboardText);

    if (newHash === lastScheduleHash) {
      console.log("No changes detected in the schedule.");
      return;
    }
    lastScheduleHash = newHash;

    const scoreboardData = JSON.parse(scoreboardText);
    const games = scoreboardData.events || [];

    const container = document.getElementById("teamsContainer");
    if (!container) {
      console.error("Error: Element with ID 'teamsContainer' not found.");
      return;
    }

    container.innerHTML = ""; // Clear any existing content

    for (const team of uniqueTeams) {
      const logoUrl =
        team.logos?.find((logo) =>
          logo.rel.includes(
            ["26"].includes(team.id)
              ? "secondary_logo_on_secondary_color"
              : "primary_logo_on_primary_color",
          ),
        )?.href ||
        `https://a.espncdn.com/i/teamlogos/nba/500-dark/scoreboard/${team.abbreviation}.png`;

      const teamCard = document.createElement("div");
      teamCard.className = "team-card";
      teamCard.style.backgroundColor = `#${team.color}`;

      const teamGames = games.filter((game) =>
        game.competitions[0].competitors.some(
          (competitor) => competitor.team.id === team.id,
        ),
      );

      const gameCardHtml =
        teamGames.length > 0
          ? await buildGameCard(teamGames[0], team)
          : await buildGameCard(null, team);

      teamCard.innerHTML = `
        <div class="team-header">
          <img src="${logoUrl}" alt="${team.displayName}" class="team-logo">
          <h2 class="team-name">${team.displayName}</h2>
        </div>
        <div class="team-games">${gameCardHtml}</div>
      `;

      // Add OBS link copying functionality
      teamCard.addEventListener("click", async () => {
        const styleParams = new URLSearchParams({
          team: team.abbreviation,
        });
        const url = `https://sportsheart.ca/nba/team.html?${styleParams.toString()}`;
        try {
          await navigator.clipboard.writeText(url);
          alert(`OBS link copied for ${team.displayName}: ${url}`);
        } catch (err) {
          console.error("Failed to copy OBS link:", err);
        }
      });

      container.appendChild(teamCard);
    }
  } catch (error) {
    console.error("Error fetching NBA teams or games:", error);
  }
}

fetchAndDisplayTeams();
setInterval(fetchAndDisplayTeams, 5000);

// Game Card Customization functionality
const defaultStyles = {
  backgroundColor: "#1a1a1a",
  backgroundOpacity: 100,
  textColor: "#ffffff",
};

// Load saved styles or use defaults, with URL parameters taking priority
function loadSavedStyles() {
  // Check for URL parameters first (these override localStorage)
  const urlParams = new URLSearchParams(window.location.search);
  const bgColor = urlParams.get("bgColor");
  const bgOpacity = urlParams.get("bgOpacity");
  const textColor = urlParams.get("textColor");

  // If we have URL parameters, use them
  if (bgColor || bgOpacity || textColor) {
    return {
      backgroundColor:
        bgColor && isValidHex(bgColor)
          ? bgColor
          : defaultStyles.backgroundColor,
      backgroundOpacity:
        bgOpacity !== null
          ? Math.max(0, Math.min(100, parseInt(bgOpacity)))
          : defaultStyles.backgroundOpacity,
      textColor:
        textColor && isValidHex(textColor)
          ? textColor
          : defaultStyles.textColor,
    };
  }

  // Otherwise use localStorage or defaults
  const saved = localStorage.getItem("nba-game-card-styles");
  return saved ? JSON.parse(saved) : defaultStyles;
}

// Check if we're in URL parameter mode (styles are locked)
function isUrlParameterMode() {
  const urlParams = new URLSearchParams(window.location.search);
  return (
    urlParams.has("bgColor") ||
    urlParams.has("bgOpacity") ||
    urlParams.has("textColor")
  );
}

// Save styles to localStorage (only if not in URL parameter mode)
function saveStyles(styles) {
  if (isUrlParameterMode()) {
    return; // Don't save to localStorage when URL parameters are present
  }
  localStorage.setItem("nba-game-card-styles", JSON.stringify(styles));
}

// Apply styles to all game cards (re-build gradients with new colors/opacity)
function applyStylesToCards(styles) {
  const gameCards = document.querySelectorAll(".game-card");
  gameCards.forEach((card) => {
    const awayColor = card.getAttribute("data-away-color") || "#000000";
    const homeColor = card.getAttribute("data-home-color") || "#000000";
    const dir = card.getAttribute("data-dir") === "1";
    const gradient = getTeamGradientStr(
      awayColor,
      homeColor,
      styles.backgroundColor,
      styles.backgroundOpacity,
      dir,
    );
    card.style.setProperty("background", gradient, "important");
    card.style.setProperty("color", styles.textColor, "important");
  });
}

// Validate hex color
function isValidHex(hex) {
  return /^#[0-9A-F]{6}$/i.test(hex);
}

// Update preview colors
function updatePreviews(styles) {
  document.getElementById("bg-preview").style.backgroundColor =
    styles.backgroundColor;
  document.getElementById("text-preview").style.backgroundColor =
    styles.textColor;
}

// Set up customization controls
function initializeCustomization() {
  const currentStyles = loadSavedStyles();
  const urlMode = isUrlParameterMode();

  // Get control elements
  const bgColorPicker = document.getElementById("bg-color-picker");
  const bgColorHex = document.getElementById("bg-color-hex");
  const bgOpacitySlider = document.getElementById("bg-opacity-slider");
  const bgOpacityInput = document.getElementById("bg-opacity-input");
  const textColorPicker = document.getElementById("text-color-picker");
  const textColorHex = document.getElementById("text-color-hex");
  const resetButton = document.getElementById("reset-styles");
  const panel = document.querySelector(".customization-panel");

  // If in URL parameter mode, disable the panel
  if (urlMode && panel) {
    panel.style.opacity = "0.5";
    panel.style.pointerEvents = "none";
    panel.title = "Customization is locked when using URL parameters";
  }

  // Set initial values
  bgColorPicker.value = currentStyles.backgroundColor;
  bgColorHex.value = currentStyles.backgroundColor;
  bgOpacitySlider.value = currentStyles.backgroundOpacity;
  bgOpacityInput.value = currentStyles.backgroundOpacity;
  textColorPicker.value = currentStyles.textColor;
  textColorHex.value = currentStyles.textColor;

  updatePreviews(currentStyles);
  applyStylesToCards(currentStyles);

  // Background color picker change
  bgColorPicker.addEventListener("change", (e) => {
    if (urlMode) return;
    const color = e.target.value;
    bgColorHex.value = color;
    currentStyles.backgroundColor = color;
    updatePreviews(currentStyles);
    applyStylesToCards(currentStyles);
    saveStyles(currentStyles);
  });

  // Background color hex input change
  bgColorHex.addEventListener("input", (e) => {
    if (urlMode) return;
    const color = e.target.value;
    if (isValidHex(color)) {
      bgColorPicker.value = color;
      currentStyles.backgroundColor = color;
      updatePreviews(currentStyles);
      applyStylesToCards(currentStyles);
      saveStyles(currentStyles);
    }
  });

  // Background opacity slider change
  bgOpacitySlider.addEventListener("input", (e) => {
    if (urlMode) return;
    const opacity = parseInt(e.target.value);
    bgOpacityInput.value = opacity;
    currentStyles.backgroundOpacity = opacity;
    applyStylesToCards(currentStyles);
    saveStyles(currentStyles);
  });

  // Background opacity input change
  bgOpacityInput.addEventListener("input", (e) => {
    if (urlMode) return;
    const opacity = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
    bgOpacitySlider.value = opacity;
    e.target.value = opacity;
    currentStyles.backgroundOpacity = opacity;
    applyStylesToCards(currentStyles);
    saveStyles(currentStyles);
  });

  // Text color picker change
  textColorPicker.addEventListener("change", (e) => {
    if (urlMode) return;
    const color = e.target.value;
    textColorHex.value = color;
    currentStyles.textColor = color;
    updatePreviews(currentStyles);
    applyStylesToCards(currentStyles);
    saveStyles(currentStyles);
  });

  // Text color hex input change
  textColorHex.addEventListener("input", (e) => {
    if (urlMode) return;
    const color = e.target.value;
    if (isValidHex(color)) {
      textColorPicker.value = color;
      currentStyles.textColor = color;
      updatePreviews(currentStyles);
      applyStylesToCards(currentStyles);
      saveStyles(currentStyles);
    }
  });

  // Reset button
  resetButton.addEventListener("click", () => {
    if (urlMode) return;
    // Reset to defaults
    bgColorPicker.value = defaultStyles.backgroundColor;
    bgColorHex.value = defaultStyles.backgroundColor;
    bgOpacitySlider.value = defaultStyles.backgroundOpacity;
    bgOpacityInput.value = defaultStyles.backgroundOpacity;
    textColorPicker.value = defaultStyles.textColor;
    textColorHex.value = defaultStyles.textColor;

    // Update current styles - use explicit assignment for immediate reactivity
    currentStyles.backgroundColor = defaultStyles.backgroundColor;
    currentStyles.backgroundOpacity = defaultStyles.backgroundOpacity;
    currentStyles.textColor = defaultStyles.textColor;

    updatePreviews(currentStyles);
    applyStylesToCards(currentStyles);
    saveStyles(currentStyles);
  });

  // Re-apply styles periodically to catch any dynamically created cards
  setInterval(() => {
    const currentStyles = loadSavedStyles();
    applyStylesToCards(currentStyles);
  }, 5000);
}

// Initialize customization after DOM is loaded
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeCustomization);
} else {
  initializeCustomization();
}

// Make functions available globally for the team.html page
window.getCustomStyles = loadSavedStyles;
window.applyCustomStyles = applyStylesToCards;

/* ── Sports Ticker OBS link (teams.html) ───────────────────── */
(function initTickerObsLink() {
  var SPEED_KEY = "nba-ticker-speed";
  var DEFAULT_SPEED = 6;
  var bar = document.getElementById("tickerObsBar");
  if (!bar) return;

  var copyBtn = document.getElementById("ticker-obs-copy");
  var speedInput = document.getElementById("ticker-speed-input");

  function clampSpeed(value) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) return DEFAULT_SPEED;
    return Math.min(60, Math.max(1, n));
  }

  var saved = parseInt(localStorage.getItem(SPEED_KEY), 10);
  if (speedInput) {
    speedInput.value = isFinite(saved) && saved > 0 ? clampSpeed(saved) : DEFAULT_SPEED;
    speedInput.addEventListener("input", function () {
      speedInput.value = clampSpeed(speedInput.value);
      localStorage.setItem(SPEED_KEY, String(clampSpeed(speedInput.value)));
    });
    speedInput.addEventListener("blur", function () {
      speedInput.value = clampSpeed(speedInput.value);
      localStorage.setItem(SPEED_KEY, String(clampSpeed(speedInput.value)));
    });
  }

  function tickerUrl() {
    var speed = speedInput ? clampSpeed(speedInput.value) : DEFAULT_SPEED;
    return "https://sportsheart.ca/nba/ticker?speed=" + speed;
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async function () {
      var url = tickerUrl();
      var original = copyBtn.textContent;
      try {
        await navigator.clipboard.writeText(url);
      } catch (err) {
        console.error("Failed to copy ticker link:", err);
        window.prompt("Copy this NBA ticker link:", url);
        return;
      }
      copyBtn.classList.add("is-copied");
      copyBtn.textContent = "\u2713 Copied!";
      setTimeout(function () {
        copyBtn.classList.remove("is-copied");
        copyBtn.textContent = original;
      }, 2000);
    });
  }

  var preview = bar.querySelector(".ticker-obs-preview");
  if (preview) {
    preview.addEventListener("click", function () {
      preview.setAttribute("href", tickerUrl());
    });
  }
})();

// Auth button in the navbar
(function () {
  var c = document.getElementById("auth-button-container");
  if (c && typeof createAuthButton === "function")
    c.appendChild(createAuthButton());
})();
