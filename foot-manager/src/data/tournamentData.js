/**
 * tournamentData.js — the summer tournaments the manager can take charge in
 * (utils/tournaments.js): which ones exist, when they are played, who can
 * enter, their format, hosts and the real roll of honour they start from.
 *
 * Calendar: season 1 is 2025/26, so the summer after season N is the year
 * 2025 + N (utils/schedule.js BASE_YEAR). Real cycles:
 *   World Cup             2026, 2030, …   (48 nations)
 *   EURO, Copa América    2028, 2032, …   (same summer: enter one)
 *   AFCON, Asian Cup,
 *   Gold Cup              2027, 2029, …   (odd years: enter one)
 *   Club World Cup        2029, 2033, …   (32 clubs, groups → knockout, as in 2025)
 *
 * Every tournament is groups of four then a single-match knockout. `ko` is the
 * size of the first knockout round; the best third-placed sides fill it when
 * it is bigger than two per group.
 */

/** [nationality (database spelling), confederation, level (typical squad OVR), FIFA code, colour] */
// prettier-ignore
const NATION_ROWS = [
  // UEFA
  ["France", "UEFA", 85, "FRA", "#1E3A8A"], ["Spain", "UEFA", 85, "ESP", "#C8102E"], ["England", "UEFA", 84, "ENG", "#1B2A4A"],
  ["Portugal", "UEFA", 83, "POR", "#B00020"], ["Germany", "UEFA", 83, "GER", "#1A1A1A"], ["Netherlands", "UEFA", 82, "NED", "#F36C21"],
  ["Italy", "UEFA", 81, "ITA", "#0057B8"], ["Belgium", "UEFA", 80, "BEL", "#C8102E"], ["Croatia", "UEFA", 79, "CRO", "#D7141A"],
  ["Denmark", "UEFA", 78, "DEN", "#C60C30"], ["Switzerland", "UEFA", 78, "SUI", "#D52B1E"], ["Austria", "UEFA", 77, "AUT", "#ED2939"],
  ["Norway", "UEFA", 77, "NOR", "#BA0C2F"], ["Türkiye", "UEFA", 77, "TUR", "#E30A17"], ["Serbia", "UEFA", 76, "SRB", "#C6363C"],
  ["Poland", "UEFA", 76, "POL", "#DC143C"], ["Ukraine", "UEFA", 76, "UKR", "#E5B800"], ["Sweden", "UEFA", 76, "SWE", "#E0B000"],
  ["Czechia", "UEFA", 75, "CZE", "#D7141A"], ["Scotland", "UEFA", 75, "SCO", "#1C2C5B"], ["Hungary", "UEFA", 75, "HUN", "#CE2939"],
  ["Greece", "UEFA", 75, "GRE", "#0D5EAF"], ["Georgia", "UEFA", 74, "GEO", "#E8112D"], ["Wales", "UEFA", 74, "WAL", "#C8102E"],
  ["Slovakia", "UEFA", 74, "SVK", "#0B4EA2"], ["Slovenia", "UEFA", 74, "SVN", "#005DA4"], ["Romania", "UEFA", 74, "ROU", "#D4A900"],
  ["Republic of Ireland", "UEFA", 73, "IRL", "#169B62"], ["Albania", "UEFA", 72, "ALB", "#E41E20"], ["Bosnia and Herzegovina", "UEFA", 72, "BIH", "#002395"],
  ["Northern Ireland", "UEFA", 71, "NIR", "#00843D"], ["Iceland", "UEFA", 70, "ISL", "#02529C"], ["Finland", "UEFA", 70, "FIN", "#002F6C"],
  ["Israel", "UEFA", 70, "ISR", "#0038B8"], ["North Macedonia", "UEFA", 69, "MKD", "#D20000"], ["Montenegro", "UEFA", 69, "MNE", "#C40308"],
  ["Kosovo", "UEFA", 69, "KVX", "#244AA5"], ["Bulgaria", "UEFA", 68, "BUL", "#00966E"], ["Luxembourg", "UEFA", 67, "LUX", "#EF3340"],
  ["Armenia", "UEFA", 67, "ARM", "#D90012"], ["Cyprus", "UEFA", 66, "CYP", "#D57800"], ["Azerbaijan", "UEFA", 65, "AZE", "#00B5E2"],
  ["Belarus", "UEFA", 64, "BLR", "#C8313E"], ["Kazakhstan", "UEFA", 64, "KAZ", "#00AFCA"], ["Estonia", "UEFA", 64, "EST", "#0072CE"],
  ["Lithuania", "UEFA", 64, "LTU", "#C99700"], ["Latvia", "UEFA", 63, "LVA", "#9E3039"], ["Moldova", "UEFA", 62, "MDA", "#0046AE"],
  ["Faroe Islands", "UEFA", 62, "FRO", "#0065BD"], ["Malta", "UEFA", 60, "MLT", "#CF142B"], ["Andorra", "UEFA", 58, "AND", "#10069F"],
  ["Liechtenstein", "UEFA", 57, "LIE", "#002B7F"], ["Gibraltar", "UEFA", 55, "GIB", "#DA000C"],
  // CONMEBOL
  ["Argentina", "CONMEBOL", 84, "ARG", "#5B9BD5"], ["Brazil", "CONMEBOL", 84, "BRA", "#E6C200"], ["Uruguay", "CONMEBOL", 80, "URU", "#5CBFEB"],
  ["Colombia", "CONMEBOL", 79, "COL", "#E0B400"], ["Ecuador", "CONMEBOL", 77, "ECU", "#E5C400"], ["Paraguay", "CONMEBOL", 75, "PAR", "#D52B1E"],
  ["Chile", "CONMEBOL", 74, "CHI", "#D52B1E"], ["Peru", "CONMEBOL", 73, "PER", "#D91023"], ["Venezuela", "CONMEBOL", 73, "VEN", "#7B1E1E"],
  ["Bolivia", "CONMEBOL", 69, "BOL", "#007934"],
  // CONCACAF
  ["United States", "CONCACAF", 77, "USA", "#1F2A44"], ["Mexico", "CONCACAF", 77, "MEX", "#006847"], ["Canada", "CONCACAF", 76, "CAN", "#D80621"],
  ["Panama", "CONCACAF", 72, "PAN", "#DA121A"], ["Costa Rica", "CONCACAF", 71, "CRC", "#CE1126"], ["Jamaica", "CONCACAF", 71, "JAM", "#C9A800"],
  ["Honduras", "CONCACAF", 69, "HON", "#0073CF"], ["Curacao", "CONCACAF", 67, "CUW", "#002B7F"], ["El Salvador", "CONCACAF", 66, "SLV", "#0F47AF"],
  ["Haiti", "CONCACAF", 66, "HAI", "#00209F"], ["Guatemala", "CONCACAF", 66, "GUA", "#4997D0"], ["Suriname", "CONCACAF", 66, "SUR", "#377E3F"],
  ["Trinidad and Tobago", "CONCACAF", 65, "TRI", "#CE1126"], ["Dominican Republic", "CONCACAF", 63, "DOM", "#002D62"], ["Nicaragua", "CONCACAF", 62, "NCA", "#0067C6"],
  ["Cuba", "CONCACAF", 62, "CUB", "#002A8F"], ["Grenada", "CONCACAF", 58, "GRN", "#CE1126"], ["Bermuda", "CONCACAF", 58, "BER", "#C8102E"],
  // CAF
  ["Morocco", "CAF", 81, "MAR", "#C1272D"], ["Senegal", "CAF", 79, "SEN", "#00853F"], ["Nigeria", "CAF", 78, "NGA", "#008751"],
  ["Egypt", "CAF", 77, "EGY", "#CE1126"], ["Algeria", "CAF", 77, "ALG", "#006233"], ["Côte d'Ivoire", "CAF", 77, "CIV", "#F77F00"],
  ["Cameroon", "CAF", 75, "CMR", "#007A5E"], ["Ghana", "CAF", 75, "GHA", "#C9A500"], ["Mali", "CAF", 75, "MLI", "#14B53A"],
  ["Tunisia", "CAF", 74, "TUN", "#E70013"], ["Congo DR", "CAF", 74, "COD", "#0079D6"], ["South Africa", "CAF", 73, "RSA", "#007749"],
  ["Burkina Faso", "CAF", 73, "BFA", "#EF2B2D"], ["Cabo Verde", "CAF", 72, "CPV", "#003893"], ["Guinea", "CAF", 72, "GUI", "#CE1126"],
  ["Gabon", "CAF", 71, "GAB", "#009E60"], ["Angola", "CAF", 70, "ANG", "#CC092F"], ["Zambia", "CAF", 70, "ZAM", "#198A00"],
  ["Equatorial Guinea", "CAF", 69, "EQG", "#3E9A00"], ["Uganda", "CAF", 68, "UGA", "#C9A800"], ["Benin", "CAF", 68, "BEN", "#008751"],
  ["Mauritania", "CAF", 67, "MTN", "#006233"], ["Kenya", "CAF", 67, "KEN", "#006600"], ["Guinea-Bissau", "CAF", 67, "GNB", "#CE1126"],
  ["Gambia", "CAF", 67, "GAM", "#3A7728"], ["Comoros", "CAF", 66, "COM", "#3A75C4"], ["Mozambique", "CAF", 66, "MOZ", "#007168"],
  ["Zimbabwe", "CAF", 66, "ZIM", "#006400"], ["Togo", "CAF", 66, "TOG", "#006A4E"], ["Tanzania", "CAF", 65, "TAN", "#1EB53A"],
  ["Libya", "CAF", 65, "LBY", "#E70013"], ["Madagascar", "CAF", 65, "MAD", "#FC3D32"], ["Congo", "CAF", 65, "CGO", "#009543"],
  ["Sudan", "CAF", 64, "SDN", "#D21034"], ["Sierra Leone", "CAF", 64, "SLE", "#1EB53A"], ["Namibia", "CAF", 63, "NAM", "#003580"],
  ["Malawi", "CAF", 62, "MWI", "#CE1126"], ["Rwanda", "CAF", 62, "RWA", "#00A1DE"], ["Liberia", "CAF", 61, "LBR", "#002868"],
  // AFC
  ["Japan", "AFC", 79, "JPN", "#000080"], ["Korea Republic", "AFC", 77, "KOR", "#C60C30"], ["Iran", "AFC", 76, "IRN", "#239F40"],
  ["Australia", "AFC", 75, "AUS", "#D4AA00"], ["Saudi Arabia", "AFC", 72, "KSA", "#006C35"], ["Uzbekistan", "AFC", 71, "UZB", "#1EB53A"],
  ["Qatar", "AFC", 70, "QAT", "#8A1538"], ["Iraq", "AFC", 70, "IRQ", "#007A3D"], ["United Arab Emirates", "AFC", 69, "UAE", "#00732F"],
  ["Jordan", "AFC", 69, "JOR", "#CE1126"], ["Oman", "AFC", 67, "OMA", "#DB161B"], ["China PR", "AFC", 66, "CHN", "#DE2910"],
  ["Syria", "AFC", 66, "SYR", "#CE1126"], ["Bahrain", "AFC", 66, "BHR", "#CE1126"], ["Indonesia", "AFC", 66, "IDN", "#CE1126"],
  ["Palestine", "AFC", 65, "PLE", "#007A3D"], ["Thailand", "AFC", 65, "THA", "#241D4F"], ["Vietnam", "AFC", 65, "VIE", "#DA251D"],
  ["Kyrgyzstan", "AFC", 63, "KGZ", "#E8112D"], ["Lebanon", "AFC", 63, "LBN", "#ED1C24"], ["Tajikistan", "AFC", 63, "TJK", "#006600"],
  ["Malaysia", "AFC", 63, "MAS", "#010066"], ["India", "AFC", 62, "IND", "#0F4C9C"], ["Kuwait", "AFC", 62, "KUW", "#007A3D"],
  ["Philippines", "AFC", 60, "PHI", "#0038A8"], ["Hong Kong", "AFC", 59, "HKG", "#DE2910"],
  // OFC
  ["New Zealand", "OFC", 69, "NZL", "#2B2B2B"], ["New Caledonia", "OFC", 59, "NCL", "#0035AD"], ["Fiji", "OFC", 58, "FIJ", "#68BFE5"],
  ["Tahiti", "OFC", 56, "TAH", "#CE1126"], ["Solomon Islands", "OFC", 57, "SOL", "#0051BA"], ["Vanuatu", "OFC", 56, "VAN", "#D21034"],
  ["Papua New Guinea", "OFC", 55, "PNG", "#CE1126"],
];

export const NATIONS = NATION_ROWS.map(([name, confed, level, code, color]) => ({ name, confed, level, code, color }));
export const NATION_BY_NAME = Object.fromEntries(NATIONS.map((n) => [n.name, n]));

/** Stable team id of a nation in a tournament. */
export const nationId = (name) => `nat_${(NATION_BY_NAME[name]?.code || String(name).replace(/[^A-Za-z]/g, "").slice(0, 6)).toUpperCase()}`;

/**
 * Map points for nations the 1:110m outlines don't draw (small islands, city
 * states) or share with a neighbour (the UK's home nations): [lon, lat].
 */
// prettier-ignore
export const NATION_POINTS = {
  England: [-1.6, 52.7], Scotland: [-4.2, 56.8], Wales: [-3.7, 52.3], "Northern Ireland": [-6.7, 54.6],
  Bahrain: [50.55, 26.05], "Cabo Verde": [-23.6, 15.1], Curacao: [-68.95, 12.15], Comoros: [43.3, -11.7], Malta: [14.4, 35.9],
  "Hong Kong": [114.2, 22.3], Grenada: [-61.7, 12.1], Bermuda: [-64.78, 32.3], Andorra: [1.55, 42.55], Liechtenstein: [9.55, 47.15],
  "Faroe Islands": [-6.9, 62.0], Gibraltar: [-5.35, 36.14], Tahiti: [-149.4, -17.65], Singapore: [103.8, 1.35], "Trinidad and Tobago": [-61.25, 10.45],
  Luxembourg: [6.1, 49.8], Kosovo: [20.9, 42.6], Montenegro: [19.3, 42.8], Palestine: [35.2, 31.9], Qatar: [51.2, 25.3], Jamaica: [-77.3, 18.1],
  Haiti: [-72.7, 18.9], "Dominican Republic": [-70.5, 18.8], "Equatorial Guinea": [10.4, 1.6], Gambia: [-15.3, 13.45], "Guinea-Bissau": [-15.0, 12.0],
  Lebanon: [35.85, 33.9], Israel: [34.9, 31.2], Cyprus: [33.2, 35.0], Kuwait: [47.6, 29.3], "El Salvador": [-88.9, 13.7], Belize: [-88.7, 17.2],
};

export const CONFEDS = {
  UEFA: { name: "Europe", region: "EUROPE" },
  CONMEBOL: { name: "South America", region: "AMERICAS" },
  CONCACAF: { name: "North & Central America", region: "NORTH_AMERICA" },
  CAF: { name: "Africa", region: "AFRICA" },
  AFC: { name: "Asia", region: "ASIA" },
  OFC: { name: "Oceania", region: "ASIA" },
};

/**
 * Map views: "globe" spins a globe to the selected country (World Cup, Club
 * World Cup); the others are flat maps of one region, lon/lat boxes.
 */
export const MAP_REGIONS = {
  WORLD: { kind: "globe", name: "World" },
  EUROPE: { kind: "flat", name: "Europe", lon: [-25, 50], lat: [29, 71] },
  AMERICAS: { kind: "flat", name: "The Americas", lon: [-125, -30], lat: [-56, 50] },
  NORTH_AMERICA: { kind: "flat", name: "North & Central America", lon: [-125, -55], lat: [4, 52] },
  AFRICA: { kind: "flat", name: "Africa", lon: [-26, 56], lat: [-36, 38] },
  ASIA: { kind: "flat", name: "Asia", lon: [30, 158], lat: [-47, 52] },
};

/**
 * The tournaments. `years(y)` — played in summer y. `slots` — places per
 * confederation (the best-rated nations take them; hosts are always in).
 * `guests` — nations invited from another confederation (Copa América).
 * names: [licensed, unlicensed]; short: [licensed, unlicensed].
 */
export const TOURNAMENTS = {
  WC: {
    key: "WC",
    names: ["FIFA World Cup", "World Championship"],
    short: ["World Cup", "World Champ."],
    kind: "nations",
    field: 48,
    groups: 12,
    ko: 32,
    region: "WORLD",
    icon: "earth",
    color: "#FFC94A",
    years: (y) => y >= 2026 && (y - 2026) % 4 === 0,
    slots: { UEFA: 16, CAF: 9, AFC: 8, CONMEBOL: 6, CONCACAF: 6, OFC: 1, PLAYOFF: 2 },
    start: [5, 11], // month index, day: 11 June
    prestige: 1,
  },
  EURO: {
    key: "EURO",
    names: ["UEFA European Championship", "European Nations Cup"],
    short: ["EURO", "Euro Nations Cup"],
    kind: "nations",
    field: 24,
    groups: 6,
    ko: 16,
    region: "EUROPE",
    icon: "star",
    color: "#4DA3FF",
    years: (y) => y >= 2028 && (y - 2028) % 4 === 0,
    slots: { UEFA: 24 },
    start: [5, 9],
    prestige: 0.85,
  },
  COPA: {
    key: "COPA",
    names: ["Copa América", "South American Championship"],
    short: ["Copa América", "S. American Champ."],
    kind: "nations",
    field: 16,
    groups: 4,
    ko: 8,
    extraTime: "final", // the earlier rounds go straight to penalties
    region: "AMERICAS",
    icon: "sunny",
    color: "#00C7BE",
    years: (y) => y >= 2028 && (y - 2028) % 4 === 0,
    slots: { CONMEBOL: 10, CONCACAF: 6 },
    start: [5, 19],
    prestige: 0.8,
  },
  AFCON: {
    key: "AFCON",
    names: ["Africa Cup of Nations", "African Nations Championship"],
    short: ["AFCON", "African Champ."],
    kind: "nations",
    field: 24,
    groups: 6,
    ko: 16,
    region: "AFRICA",
    icon: "flame",
    color: "#FFA53D",
    years: (y) => y >= 2027 && (y - 2027) % 2 === 0,
    slots: { CAF: 24 },
    start: [5, 19],
    prestige: 0.65,
  },
  ASIAN: {
    key: "ASIAN",
    names: ["AFC Asian Cup", "Asian Nations Cup"],
    short: ["Asian Cup", "Asian Nations Cup"],
    kind: "nations",
    field: 24,
    groups: 6,
    ko: 16,
    region: "ASIA",
    icon: "flower",
    color: "#FF5C7A",
    years: (y) => y >= 2027 && (y - 2027) % 4 === 0,
    slots: { AFC: 24 },
    start: [5, 12],
    prestige: 0.6,
  },
  GOLD: {
    key: "GOLD",
    names: ["CONCACAF Gold Cup", "North American Championship"],
    short: ["Gold Cup", "N. American Champ."],
    kind: "nations",
    field: 16,
    groups: 4,
    ko: 8,
    extraTime: "final", // the earlier rounds go straight to penalties
    region: "NORTH_AMERICA",
    icon: "medal",
    color: "#E6C200",
    years: (y) => y >= 2027 && (y - 2027) % 2 === 0,
    slots: { CONCACAF: 16 },
    start: [5, 15],
    prestige: 0.55,
  },
  CWC: {
    key: "CWC",
    names: ["FIFA Club World Cup", "World Club Championship"],
    short: ["Club World Cup", "World Club Champ."],
    kind: "clubs",
    field: 32,
    groups: 8,
    ko: 16,
    region: "WORLD",
    icon: "trophy",
    color: "#A78BFA",
    years: (y) => y >= 2029 && (y - 2029) % 4 === 0,
    slots: { UEFA: 12, CONMEBOL: 6, CONCACAF: 4, AFC: 4, CAF: 4, OFC: 1, HOST: 1 },
    start: [5, 14],
    prestige: 0.9,
  },
};
export const TOURNAMENT_ORDER = ["WC", "EURO", "COPA", "CWC", "AFCON", "ASIAN", "GOLD"];

/** Hosts by tournament and year (always qualify). Later editions rotate (tournaments.js). */
// prettier-ignore
export const HOSTS = {
  WC: { 2026: ["United States", "Mexico", "Canada"], 2030: ["Spain", "Portugal", "Morocco", "Argentina", "Uruguay", "Paraguay"], 2034: ["Saudi Arabia"] },
  EURO: { 2028: ["England", "Scotland", "Wales", "Republic of Ireland"], 2032: ["Italy", "Türkiye"] },
  COPA: { 2028: ["Brazil"], 2032: ["Chile"] },
  AFCON: { 2027: ["Kenya", "Uganda", "Tanzania"], 2029: ["Egypt"], 2031: ["Senegal"] },
  ASIAN: { 2027: ["Saudi Arabia"], 2031: ["Australia"] },
  GOLD: { 2027: ["United States"], 2029: ["Mexico"], 2031: ["Canada"] },
  CWC: { 2029: ["United States"], 2033: ["Spain"] },
};

/** Host cities by country (venues of the matches). */
// prettier-ignore
export const HOST_CITIES = {
  "United States": ["New York New Jersey", "Los Angeles", "Dallas", "Miami", "Atlanta", "Seattle", "Houston", "Philadelphia", "Kansas City", "Boston", "San Francisco Bay Area"],
  Mexico: ["Mexico City", "Guadalajara", "Monterrey"], Canada: ["Toronto", "Vancouver", "Montreal"],
  Spain: ["Madrid", "Barcelona", "Seville", "Bilbao", "Valencia"], Portugal: ["Lisbon", "Porto"], Morocco: ["Casablanca", "Rabat", "Marrakesh", "Tangier"],
  Argentina: ["Buenos Aires"], Uruguay: ["Montevideo"], Paraguay: ["Asunción"], "Saudi Arabia": ["Riyadh", "Jeddah", "Dammam", "Abha"],
  England: ["London", "Manchester", "Birmingham", "Liverpool", "Newcastle"], Scotland: ["Glasgow"], Wales: ["Cardiff"], "Republic of Ireland": ["Dublin"],
  Italy: ["Rome", "Milan", "Turin", "Naples", "Florence"], "Türkiye": ["Istanbul", "Ankara", "Izmir"], Brazil: ["Rio de Janeiro", "São Paulo", "Belo Horizonte", "Porto Alegre"],
  Chile: ["Santiago", "Valparaíso"], Kenya: ["Nairobi"], Uganda: ["Kampala"], Tanzania: ["Dar es Salaam"], Egypt: ["Cairo", "Alexandria"],
  Senegal: ["Dakar", "Thiès"], Australia: ["Sydney", "Melbourne", "Brisbane", "Perth"],
};

/** Host city → its country. */
export const CITY_COUNTRY = Object.fromEntries(Object.entries(HOST_CITIES).flatMap(([country, cities]) => cities.map((c) => [c, country])));

/** The real roll of honour each tournament starts from: [year, winner, runner-up]. */
// prettier-ignore
export const PAST_WINNERS = {
  WC: [[2026, "Spain", "Argentina"], [2022, "Argentina", "France"], [2018, "France", "Croatia"], [2014, "Germany", "Argentina"], [2010, "Spain", "Netherlands"], [2006, "Italy", "France"], [2002, "Brazil", "Germany"], [1998, "France", "Brazil"]],
  EURO: [[2024, "Spain", "England"], [2020, "Italy", "England"], [2016, "Portugal", "France"], [2012, "Spain", "Italy"], [2008, "Spain", "Germany"]],
  COPA: [[2024, "Argentina", "Colombia"], [2021, "Argentina", "Brazil"], [2019, "Brazil", "Peru"], [2016, "Chile", "Argentina"], [2015, "Chile", "Argentina"]],
  AFCON: [[2025, "Senegal", "Morocco"], [2023, "Côte d'Ivoire", "Nigeria"], [2021, "Senegal", "Egypt"], [2019, "Algeria", "Senegal"], [2017, "Cameroon", "Egypt"]],
  ASIAN: [[2023, "Qatar", "Jordan"], [2019, "Qatar", "Japan"], [2015, "Australia", "Korea Republic"], [2011, "Japan", "Australia"]],
  GOLD: [[2025, "Mexico", "United States"], [2023, "Mexico", "Panama"], [2021, "United States", "Mexico"], [2019, "Mexico", "United States"]],
  CWC: [[2025, "Chelsea", "Paris Saint-Germain", "club"]],
};

/**
 * Club World Cup entrants the database world doesn't have (Africa, Mexico,
 * Oceania): generated squads. [name, confederation, country, rating, colour]
 */
// prettier-ignore
export const CWC_EXTRA_CLUBS = [
  ["Al Ahly", "CAF", "Egypt", 72, "#C8102E"], ["Mamelodi Sundowns", "CAF", "South Africa", 70, "#E6C200"],
  ["Wydad AC", "CAF", "Morocco", 69, "#C8102E"], ["Espérance de Tunis", "CAF", "Tunisia", 69, "#C8102E"],
  ["CF Monterrey", "CONCACAF", "Mexico", 71, "#1F3B73"], ["CF Pachuca", "CONCACAF", "Mexico", 70, "#1F3B73"],
  ["Club América", "CONCACAF", "Mexico", 72, "#F5D100"], ["Auckland City", "OFC", "New Zealand", 58, "#1E4FA3"],
];

/** Country of a world-league country name → confederation (Club World Cup). */
export const COUNTRY_CONFED = {
  England: "UEFA", Spain: "UEFA", Italy: "UEFA", Germany: "UEFA", France: "UEFA", Portugal: "UEFA", Netherlands: "UEFA", Belgium: "UEFA",
  Scotland: "UEFA", Turkey: "UEFA", "Türkiye": "UEFA", Argentina: "CONMEBOL", Brazil: "CONMEBOL", USA: "CONCACAF", "United States": "CONCACAF",
  Mexico: "CONCACAF", Japan: "AFC", "South Korea": "AFC", "Korea Republic": "AFC", "Saudi Arabia": "AFC",
  Greece: "UEFA", Czechia: "UEFA", Denmark: "UEFA", Norway: "UEFA", Austria: "UEFA", Switzerland: "UEFA", Poland: "UEFA", Sweden: "UEFA",
  Croatia: "UEFA", Ukraine: "UEFA", Cyprus: "UEFA", Hungary: "UEFA", Romania: "UEFA", Azerbaijan: "UEFA", Finland: "UEFA", Ireland: "UEFA",
  Colombia: "CONMEBOL", Chile: "CONMEBOL", Uruguay: "CONMEBOL", Paraguay: "CONMEBOL", Ecuador: "CONMEBOL", Peru: "CONMEBOL", Bolivia: "CONMEBOL", Venezuela: "CONMEBOL",
  China: "AFC", Australia: "AFC", UAE: "AFC", India: "AFC",
};
/** World-league country → nationality spelling used by the maps and flags. */
export const COUNTRY_NATION = { USA: "United States", "South Korea": "Korea Republic", Turkey: "Türkiye", China: "China PR", Ireland: "Republic of Ireland", UAE: "United Arab Emirates" };
