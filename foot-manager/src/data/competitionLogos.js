/**
 * competitionLogos.js — the real logo of every competition in the game, from
 * SportsAPI Pro (`images/competitions/<id>`; the images need no API key).
 *
 * Looked up by the name the game shows, so old saves, player records and
 * honours find theirs too. Unlicensed saves use look-alike names ("English
 * First Division"), which match nothing here and get the fallback icon
 * (components/CompetitionLogo.js).
 *
 * `scripts/fetchLeagues.js` finds the ids still missing here (FOUND_IDS).
 */
import { FOUND_IDS } from "./competitionLogosFound";

export const COMPETITION_API_IDS = {
  ...FOUND_IDS,
  // Leagues (names as in worldLeagues.js, then the API's own)
  "Premier League": 7, Championship: 1, "League One": 2, "League Two": 3,
  "La Liga": 11, LaLiga: 11, "La Liga 2": 12, "LaLiga 2": 12,
  Bundesliga: 25, "2. Bundesliga": 26, "Bundesliga 2": 26, "3. Liga": 34,
  "Ligue 1": 35, "Ligue 2": 36, "Ligue 3": 357, National: 357,
  "Serie A": 17, "Serie B": 18, "Serie C": 6168,
  Eredivisie: 57, "Primeira Liga": 73, "Liga Portugal": 73, "Pro League": 98, "Süper Lig": 78,
  Premiership: 61, "Scottish Premiership": 61, "Major League Soccer": 104, MLS: 104, "MLS Cup": 104,
  "Série A": 113, "J1 League": 147, "Saudi Pro League": 649, "K League 1": 618,
  "Primera Federación": 7865, "Eerste Divisie": 58, "Liga Portugal 2": 74, "Challenger Pro League": 6142, "1. Lig": 81, "Scottish Championship": 62,
  "Série B": 116, "Primera Nacional": 419, "J2 League": 148, "Saudi First Division": 5502, "K League 2": 5557,
  "Super League Greece": 84, "Chance Liga": 117, "Danish Superliga": 119, Eliteserien: 131, "Austrian Bundesliga": 111, "Swiss Super League": 95,
  Ekstraklasa: 153, Allsvenskan: 122, HNL: 158, "Ukrainian Premier League": 129, "Cyprus League": 160, "NB I": 137, "Romanian SuperLiga": 136,
  "Azerbaijan Premier League": 5618, Veikkausliiga: 126, "Irish Premier Division": 68, "Liga MX": 141, Liguilla: 141, "Liga BetPlay": 620,
  "Liga de Primera": 135, "Liga AUF Uruguaya": 617, "Copa de Primera": 621, LigaPro: 5062, "Liga 1 Perú": 583, "División Profesional": 5055,
  "Liga FUTVE": 634, "Chinese Super League": 150, "A-League Men": 151, "Finals Series": 151, "UAE Pro League": 549, "Indian Super League": 6172, ISL: 6172, "ISL play-offs": 6172,
  // Domestic cups
  "DFB-Pokal": 28, "Turkish Cup": 80, "King's Cup": 5501, "Taça da Liga": 76, "Scottish League Cup": 64, "J.League Cup": 619, "Emperor's Cup": 149,
  "Greek Cup": 87, "Czech Cup": 363, "DBU Pokalen": 121, "Norwegian Cup": 133, "ÖFB-Cup": 356, "Swiss Cup": 97, "Polish Cup": 157, "Svenska Cupen": 124,
  "Croatian Cup": 159, "Ukrainian Cup": 355, "Cypriot Cup": 162, "Magyar Kupa": 138, "Cupa României": 387, "Azerbaijan Cup": 5804, "Suomen Cup": 128,
  "FAI Cup": 69, "Copa Colombia": 616, "Copa Chile": 593, "Copa Uruguay": 7847, "Copa Paraguay": 7127, "Copa Ecuador": 7225, "Copa de la Liga": 9051,
  "Copa Venezuela": 5695, "Chinese FA Cup": 5510, "Australia Cup": 6193, "UAE President's Cup": 6346, "Indian Super Cup": 7045,
  "FA Cup": 8, "EFL Cup": 9, "Carabao Cup": 9, "Copa del Rey": 13, "Coppa Italia": 20, "Coupe de France": 37,
  "Taça de Portugal": 75, "Belgian Cup": 100, "Scottish Cup": 63, "U.S. Open Cup": 348, "US Open Cup": 348,
  "Copa do Brasil": 115, "Copa Argentina": 640, "Korea Cup": 626, "Korean FA Cup": 626,
  // Super cups
  "DFL-Supercup": 32, "Trophée des Champions": 40, "Johan Cruijff Schaal": 60, "Supertaça Cândido de Oliveira": 77, "Turkish Super Cup": 82,
  "Saudi Super Cup": 6164, "Belgian Super Cup": 6152, "Japanese Super Cup": 5086, "Supercopa Argentina": 5433, Mesterfinalen: 134, "Polish Super Cup": 156,
  "Supercupa României": 463, "Cypriot Super Cup": 161, "Greek Super Cup": 5673, "President of Ireland's Cup": 7195, "Chinese FA Super Cup": 5087,
  "UAE Super Cup": 5447, "Supercopa MX": 6263, "Superliga Colombiana": 5106, "Supercopa de Chile": 5546, "Supercopa Uruguaya": 7015,
  "Supercopa Paraguay": 7800, "Supercopa Ecuador": 7292,
  "FA Community Shield": 10, "Community Shield": 10, "Supercopa de España": 15, "Supercoppa Italiana": 23,
  "Supercopa do Brasil": 7284, "UEFA Super Cup": 472,
  // Europe
  "Champions League": 572, "UEFA Champions League": 572, "Europa League": 573, "UEFA Europa League": 573,
  "Conference League": 7685, "UEFA Conference League": 7685,
  // Summer tournaments
  "World Cup": 5930, "FIFA World Cup": 5930, EURO: 6316, "UEFA EURO": 6316, Euro: 6316, "Copa América": 595,
  "Africa Cup of Nations": 167, AFCON: 167, "Club World Cup": 5096, "FIFA Club World Cup": 5096,
};

const plain = (name) =>
  String(name || "")
    .replace(/\s+(19|20)\d\d(\/\d+)?$/, "") // "FIFA World Cup 2030"
    .replace(/\s+(play-offs?|winners?|champions?|final)$/i, "") // "Championship Play-offs"
    .trim();

/** SportsAPI Pro competition id for a name shown in the game, or null. */
export function competitionApiId(name) {
  if (!name) return null;
  return COMPETITION_API_IDS[String(name).trim()] || COMPETITION_API_IDS[plain(name)] || null;
}

export const competitionLogoUrl = (name) => {
  const id = typeof name === "number" ? name : competitionApiId(name);
  return id ? `https://api.sportsapipro.com/v1/football/images/competitions/${id}?imageVersion=1` : null;
};
