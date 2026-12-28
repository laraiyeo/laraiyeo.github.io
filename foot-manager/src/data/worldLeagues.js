/**
 * worldLeagues.js
 *
 * The playable football world. Each country lists its divisions top-down;
 * teams come from the bundled database (`db` league ids or exact `ids`, plus
 * `include`/`exclude` fixes for clubs the database files in the wrong league)
 * or, for divisions and clubs the database doesn't cover, from `generated`
 * club lists (real line-ups, strength = squad avg OVR).
 *
 * The world is described for the 2025/26 database; `v27` holds what is
 * different in 2026/27 (edition.js: new careers), and `since: 27` marks
 * divisions only the newer world has. Always read a division's roster through
 * tierInEdition.
 *
 * How each division is played — promotion, relegation, play-offs, fixture
 * lists — is in leagueRules.js.
 */
import { LINEUPS_27 } from "./lineups27";
import { LINEUP_BADGES_27 } from "./lineupBadges27";

const gen = (list) => list.map(([name, rating, color, team]) => ({ name, rating, color, ...(team === "B" ? { reserve: true } : {}) }));
/** A 2026/27 line-up, with the badges of the clubs that have one (lineupBadges27.js). */
const lineup = (key) =>
  gen(LINEUPS_27[key] || []).map((g, i) => {
    const [logo, away, short] = LINEUP_BADGES_27[key]?.[i] || [];
    return logo ? { ...g, logo: `https://api.sportsapipro.com/v1/football/images/competitors/${logo}`, away, short } : g;
  });
/** The database lists the 2026/27 clubs itself: no fixes needed. */
const FROM_DB = (db, size) => ({ db: [db], ids: null, include: [], exclude: [], rename: {}, generated: [], size });
/** A second division the player databases don't cover (clubs generated from the real line-up). */
const lower = (key, name, short, include = []) => ({ key, name, short, since: 27, include, size: (LINEUPS_27[key] || []).length + include.length, generated: lineup(key) });
/**
 * A country the FC 27 data has one league of. Its clubs come from the database;
 * the ones FC 27 leaves out are generated from the real table (lineups27.js).
 * Nobody goes down: the division below isn't in the game.
 */
const single = (country, nationality, flag, key, name, short, db, size) => ({ country, nationality, flag, tiers: [{ key, name, short, db: [db], size, since: 27, generated: lineup(key) }] });
/** Second teams the databases have (Real Sociedad B, Celta Fortuna, Hoffenheim II, Stuttgart II), and the army's club: they can't play in a top division. */
export const RESERVE_CLUBS = new Set(["110711", "820262", "110685", "110697", "2055"]);
export const WORLD_COUNTRIES = [
  {
    country: "England",
    nationality: "England",
    flag: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}",
    tiers: [
      { key: "ENG1", name: "Premier League", short: "EPL", db: [13], size: 20 },
      { key: "ENG2", name: "Championship", short: "EFL C", db: [14], size: 24 },
      { key: "ENG3", name: "League One", short: "EFL 1", db: [60], size: 24 },
      { key: "ENG4", name: "League Two", short: "EFL 2", db: [61], size: 24, since: 27 },
    ],
  },
  {
    country: "Spain",
    nationality: "Spain",
    flag: "\u{1F1EA}\u{1F1F8}",
    tiers: [
      { key: "ESP1", name: "La Liga", short: "LL", db: [53], include: [457], rename: { 457: "Real Sociedad" }, size: 20, v27: FROM_DB(53, 20) },
      { key: "ESP2", name: "La Liga 2", short: "LL2", db: [54], exclude: [457, 112965], size: 22, v27: FROM_DB(54, 22) },
      {
        key: "ESP3",
        name: "Primera Federación",
        short: "1RFEF",
        size: 20,
        generated: gen([
          ["CD Tenerife", 64.5, "#1D4F9C"],
          ["Racing Club Ferrol", 64, "#16254A"],
          ["FC Cartagena", 63.8, "#111111"],
          ["CD Eldense", 63.4, "#0E4D9C"],
          ["Real Madrid Castilla", 63.3, "#F2F2F2", "B"],
          ["Hércules CF", 63, "#1E5BB8"],
          ["Real Murcia CF", 62.8, "#C1121F"],
          ["CD Lugo", 62.6, "#C8102E"],
          ["SD Ponferradina", 62.4, "#1C3F94"],
          ["AD Alcorcón", 62.2, "#F4D03F"],
          ["Gimnàstic de Tarragona", 62, "#B3121A"],
          ["CE Sabadell FC", 61.8, "#2E6DB4"],
          ["UD Ibiza", 61.6, "#0D2C6C"],
          ["Athletic Club B", 61.4, "#D2122E", "B"],
          ["Algeciras CF", 61.2, "#C41E3A"],
          ["Sevilla Atlético", 61, "#D71A28", "B"],
          ["Atlético de Madrid B", 60.8, "#CB3524", "B"],
          ["Betis Deportivo", 60.6, "#0BB363", "B"],
          ["Villarreal CF B", 60.4, "#F7D300", "B"],
          ["Zamora CF", 60, "#B0192B"],
        ]),
        v27: { generated: lineup("ESP3") },
      },
    ],
  },
  {
    country: "Germany",
    nationality: "Germany",
    flag: "\u{1F1E9}\u{1F1EA}",
    tiers: [
      {
        key: "GER1",
        name: "Bundesliga",
        short: "BL",
        ids: [21, 22, 32, 112172, 175, 1824, 25, 23, 36, 1831, 100409, 169, 10029, 38, 31, 28, 111235, 110329],
        rename: { 110329: "FC St. Pauli" },
        size: 18,
        v27: FROM_DB(19, 18),
      },
      {
        key: "GER2",
        name: "2. Bundesliga",
        short: "BL2",
        ids: [166, 110636, 110502, 160, 485, 29, 503, 576, 110588, 580, 110500, 34, 531, 165, 1832, 171, 159, 10030],
        size: 18,
        v27: FROM_DB(20, 18),
      },
      { key: "GER3", name: "3. Liga", short: "3L", db: [2076], size: 20 },
    ],
  },
  {
    country: "France",
    nationality: "France",
    flag: "\u{1F1EB}\u{1F1F7}",
    tiers: [
      { key: "FRA1", name: "Ligue 1", short: "L1", db: [16], exclude: [1530], size: 18, v27: FROM_DB(16, 18) },
      { key: "FRA2", name: "Ligue 2", short: "L2", db: [17], exclude: [110329], size: 18, v27: FROM_DB(17, 18) },
      {
        key: "FRA3",
        name: "National",
        short: "NAT",
        size: 18,
        generated: gen([
          ["SM Caen", 62.8, "#0E3B8C"],
          ["AC Ajaccio", 62.6, "#C8102E"],
          ["FC Sochaux-Montbéliard", 62.3, "#F7C600"],
          ["Valenciennes FC", 62, "#C8102E"],
          ["Dijon FCO", 61.8, "#B5121B"],
          ["US Orléans", 61.5, "#F5A800"],
          ["FC Rouen 1899", 61.2, "#D71920"],
          ["FC Versailles 78", 61, "#2251A3"],
          ["FC Villefranche Beaujolais", 60.8, "#0E4D92"],
          ["Bourg-en-Bresse Péronnas", 60.6, "#C8102E"],
          ["LB Châteauroux", 60.4, "#1A3C8F"],
          ["US Concarneau", 60.2, "#1C1C1C"],
          ["US Quevilly-Rouen", 60, "#E2231A"],
          ["Le Puy Foot 43", 59.8, "#2E7D32"],
          ["FC Fleury 91", 59.6, "#1D428A"],
          ["Paris 13 Atletico", 59.4, "#1B75BB"],
          ["Stade Briochin", 59.2, "#E30613"],
          ["Aubagne Air Bel", 59, "#0B6E4F"],
        ]),
        v27: { name: "Ligue 3", short: "L3", generated: lineup("FRA3") },
      },
    ],
  },
  {
    country: "Italy",
    nationality: "Italy",
    flag: "\u{1F1EE}\u{1F1F9}",
    tiers: [
      { key: "ITA1", name: "Serie A", short: "SA", db: [31], size: 20 },
      { key: "ITA2", name: "Serie B", short: "SB", db: [32], size: 20 },
      {
        key: "ITA3",
        name: "Serie C",
        short: "SC",
        size: 20,
        generated: gen([
          ["L.R. Vicenza", 63.6, "#C8102E"],
          ["Union Brescia", 63.2, "#1F4E9C"],
          ["AS Cittadella", 62.9, "#8B1E3F"],
          ["Lecco 1912", 62.4, "#0E4B9B"],
          ["AC Trento", 62.2, "#B71C1C"],
          ["US Triestina", 62, "#C62828"],
          ["Novara FC", 61.8, "#1E4FA3"],
          ["Inter U23", 61.6, "#0068A8", "B"],
          ["AC Renate", 61.3, "#1B3E8F"],
          ["Giana Erminio", 61.1, "#D4AF37"],
          ["Arzignano Valchiampo", 60.9, "#E3B505"],
          ["UC AlbinoLeffe", 60.7, "#1565C0"],
          ["FC Lumezzane", 60.5, "#C62828"],
          ["Pro Vercelli", 60.3, "#F2F2F2"],
          ["ASD Alcione Milano", 60.1, "#F57C00"],
          ["US Pergolettese", 59.9, "#C2185B"],
          ["Dolomiti Bellunesi", 59.7, "#2E7D32"],
          ["Virtus Verona", 59.5, "#FFFFFF"],
          ["AC Ospitaletto", 59.3, "#FBC02D"],
          ["Aurora Pro Patria", 59, "#0D47A1"],
        ]),
        v27: { generated: lineup("ITA3") },
      },
    ],
  },
  {
    country: "Netherlands",
    nationality: "Netherlands",
    flag: "\u{1F1F3}\u{1F1F1}",
    tiers: [
      { key: "NED1", name: "Eredivisie", short: "ERE", db: [10], size: 18 },
      lower("NED2", "Eerste Divisie", "KKD"),
    ],
  },
  {
    country: "Portugal",
    nationality: "Portugal",
    flag: "\u{1F1F5}\u{1F1F9}",
    tiers: [
      { key: "POR1", name: "Primeira Liga", short: "PL", db: [308], size: 18 },
      lower("POR2", "Liga Portugal 2", "LP2"),
    ],
  },
  {
    country: "Belgium",
    nationality: "Belgium",
    flag: "\u{1F1E7}\u{1F1EA}",
    tiers: [
      { key: "BEL1", name: "Pro League", short: "JPL", db: [4], size: 16, v27: { size: 18 } },
      lower("BEL2", "Challenger Pro League", "CPL"),
    ],
  },
  {
    country: "Turkey",
    nationality: "Turkey",
    flag: "\u{1F1F9}\u{1F1F7}",
    tiers: [
      { key: "TUR1", name: "Süper Lig", short: "SL", db: [68], size: 18 },
      lower("TUR2", "1. Lig", "1L"),
    ],
  },
  {
    country: "Scotland",
    nationality: "Scotland",
    flag: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
    tiers: [
      {
        key: "SCO1",
        name: "Premiership",
        short: "SPFL",
        db: [50],
        size: 12,
        generated: gen([["Rangers", 70.5, "#1B458F"]]),
        v27: FROM_DB(50, 12),
      },
      lower("SCO2", "Scottish Championship", "SCH"),
    ],
  },
  {
    country: "USA",
    nationality: "United States",
    flag: "\u{1F1FA}\u{1F1F8}",
    tiers: [{ key: "USA1", name: "Major League Soccer", short: "MLS", db: [39], rename: { 112996: "Los Angeles FC" }, size: 30 }],
  },
  {
    country: "Brazil",
    nationality: "Brazil",
    flag: "\u{1F1E7}\u{1F1F7}",
    tiers: [
      {
        key: "BRA1",
        name: "Série A",
        short: "BSA",
        db: [7],
        size: 20,
        generated: gen([
          ["Santos FC", 70.2, "#FFFFFF"],
          ["Red Bull Bragantino", 70, "#E30613"],
          ["Ceará SC", 68.8, "#111111"],
          ["Mirassol FC", 68.5, "#F7D417"],
          ["EC Juventude", 68.2, "#00843D"],
          ["Sport Recife", 68, "#D50000"],
        ]),
        v27: { ...FROM_DB(7, 20), exclude: [517], generated: lineup("BRA1") },
      },
      lower("BRA2", "Série B", "BSB", [517]),
    ],
  },
  {
    country: "Argentina",
    nationality: "Argentina",
    flag: "\u{1F1E6}\u{1F1F7}",
    tiers: [
      { key: "ARG1", name: "Liga Profesional", short: "LPF", db: [353], include: [112965], rename: { 112965: "Central Córdoba SdE" }, size: 30, v27: { ...FROM_DB(353, 30), exclude: [111707, 804751], generated: lineup("ARG1") } },
      lower("ARG2", "Primera Nacional", "PN", [111707, 804751]),
    ],
  },
  {
    country: "Japan",
    nationality: "Japan",
    flag: "\u{1F1EF}\u{1F1F5}",
    tiers: [
      {
        key: "JPN1",
        name: "J1 League",
        short: "J1",
        size: 20,
        generated: gen([
          ["Vissel Kobe", 68.5, "#7A1F2B"],
          ["Sanfrecce Hiroshima", 68.2, "#5B2C83"],
          ["Kashima Antlers", 68, "#B71C1C"],
          ["Machida Zelvia", 67.6, "#1E3A8A"],
          ["Urawa Red Diamonds", 67.4, "#D50000"],
          ["Kashiwa Reysol", 67, "#F2C500"],
          ["Kawasaki Frontale", 66.8, "#00A0E9"],
          ["Gamba Osaka", 66.5, "#1F4FA0"],
          ["Cerezo Osaka", 66.3, "#E5007F"],
          ["Kyoto Sanga", 66, "#6A1B9A"],
          ["FC Tokyo", 65.8, "#1A237E"],
          ["Yokohama F. Marinos", 65.6, "#0D47A1"],
          ["Nagoya Grampus", 65.4, "#E53935"],
          ["Avispa Fukuoka", 65.1, "#1565C0"],
          ["Tokyo Verdy", 64.9, "#2E7D32"],
          ["Shimizu S-Pulse", 64.7, "#FF8F00"],
          ["Fagiano Okayama", 64.4, "#B71C1C"],
          ["Shonan Bellmare", 64.2, "#7CB342"],
          ["Albirex Niigata", 64, "#FF6F00"],
          ["Yokohama FC", 63.8, "#29B6F6"],
        ]),
        v27: { generated: lineup("JPN1") },
      },
      lower("JPN2", "J2 League", "J2"),
    ],
  },
  {
    country: "Saudi Arabia",
    nationality: "Saudi Arabia",
    flag: "\u{1F1F8}\u{1F1E6}",
    tiers: [
      { key: "KSA1", name: "Saudi Pro League", short: "SPL", db: [350], size: 18 },
      lower("KSA2", "Saudi First Division", "FDL"),
    ],
  },
  {
    country: "South Korea",
    nationality: "Korea Republic",
    flag: "\u{1F1F0}\u{1F1F7}",
    tiers: [
      { key: "KOR1", name: "K League 1", short: "K1", db: [83], size: 12, v27: { size: 14, exclude: [2055], generated: lineup("KOR1") } },
      lower("KOR2", "K League 2", "K2", [2055]),
    ],
  },
  // The rest of FC 27's leagues
  single("Greece", "Greece", "\u{1F1EC}\u{1F1F7}", "GRE1", "Super League Greece", "GSL", 63, 14),
  single("Czechia", "Czechia", "\u{1F1E8}\u{1F1FF}", "CZE1", "Chance Liga", "CZL", 319, 16),
  single("Denmark", "Denmark", "\u{1F1E9}\u{1F1F0}", "DEN1", "Danish Superliga", "DSL", 1, 12),
  single("Norway", "Norway", "\u{1F1F3}\u{1F1F4}", "NOR1", "Eliteserien", "ELI", 41, 16),
  single("Austria", "Austria", "\u{1F1E6}\u{1F1F9}", "AUT1", "Austrian Bundesliga", "ABL", 80, 12),
  single("Switzerland", "Switzerland", "\u{1F1E8}\u{1F1ED}", "SUI1", "Swiss Super League", "SSL", 189, 12),
  single("Poland", "Poland", "\u{1F1F5}\u{1F1F1}", "POL1", "Ekstraklasa", "EKS", 66, 18),
  single("Sweden", "Sweden", "\u{1F1F8}\u{1F1EA}", "SWE1", "Allsvenskan", "ALL", 56, 16),
  single("Croatia", "Croatia", "\u{1F1ED}\u{1F1F7}", "CRO1", "HNL", "HNL", 317, 10),
  single("Ukraine", "Ukraine", "\u{1F1FA}\u{1F1E6}", "UKR1", "Ukrainian Premier League", "UPL", 332, 16),
  single("Cyprus", "Cyprus", "\u{1F1E8}\u{1F1FE}", "CYP1", "Cyprus League", "CYL", 318, 14),
  single("Hungary", "Hungary", "\u{1F1ED}\u{1F1FA}", "HUN1", "NB I", "NBI", 64, 12),
  single("Romania", "Romania", "\u{1F1F7}\u{1F1F4}", "ROU1", "Romanian SuperLiga", "RSL", 330, 16),
  single("Azerbaijan", "Azerbaijan", "\u{1F1E6}\u{1F1FF}", "AZE1", "Azerbaijan Premier League", "APL", 313, 12),
  single("Finland", "Finland", "\u{1F1EB}\u{1F1EE}", "FIN1", "Veikkausliiga", "VEI", 322, 12),
  single("Ireland", "Republic of Ireland", "\u{1F1EE}\u{1F1EA}", "IRL1", "Irish Premier Division", "LOI", 65, 10),
  single("Mexico", "Mexico", "\u{1F1F2}\u{1F1FD}", "MEX1", "Liga MX", "LMX", 341, 18),
  single("Colombia", "Colombia", "\u{1F1E8}\u{1F1F4}", "COL1", "Liga BetPlay", "LBP", 336, 20),
  single("Chile", "Chile", "\u{1F1E8}\u{1F1F1}", "CHI1", "Liga de Primera", "LDP", 335, 16),
  single("Uruguay", "Uruguay", "\u{1F1FA}\u{1F1FE}", "URU1", "Liga AUF Uruguaya", "AUF", 338, 16),
  single("Paraguay", "Paraguay", "\u{1F1F5}\u{1F1FE}", "PAR1", "Copa de Primera", "CDP", 337, 12),
  single("Ecuador", "Ecuador", "\u{1F1EA}\u{1F1E8}", "ECU1", "LigaPro", "LPE", 2018, 16),
  single("Peru", "Peru", "\u{1F1F5}\u{1F1EA}", "PER1", "Liga 1 Perú", "L1P", 2020, 18),
  single("Bolivia", "Bolivia", "\u{1F1E7}\u{1F1F4}", "BOL1", "División Profesional", "DPB", 2017, 16),
  single("Venezuela", "Venezuela", "\u{1F1FB}\u{1F1EA}", "VEN1", "Liga FUTVE", "FUT", 2019, 14),
  single("China", "China PR", "\u{1F1E8}\u{1F1F3}", "CHN1", "Chinese Super League", "CSL", 2012, 16),
  single("Australia", "Australia", "\u{1F1E6}\u{1F1FA}", "AUS1", "A-League Men", "ALM", 351, 12),
  single("UAE", "United Arab Emirates", "\u{1F1E6}\u{1F1EA}", "UAE1", "UAE Pro League", "UPL", 2013, 14),
  single("India", "India", "\u{1F1EE}\u{1F1F3}", "IND1", "Indian Super League", "ISL", 2149, 14),
];

export const ALL_TIERS = WORLD_COUNTRIES.flatMap((c) =>
  c.tiers.map((t, i) => ({ ...t, country: c.country, nationality: c.nationality, flag: c.flag, level: i + 1, lowest: i === c.tiers.length - 1 })),
);
export const TIER_BY_KEY = Object.fromEntries(ALL_TIERS.map((t) => [t.key, t]));
/**
 * A division as it is in an edition's world (edition.js), or null when that
 * world doesn't have it.
 */
export function tierInEdition(tier, edition) {
  if (!tier || (tier.since || 0) > edition) return null;
  return edition >= 27 && tier.v27 ? { ...tier, ...tier.v27 } : tier;
}
/**
 * Second teams don't play in the national cup (Spain, Germany, Italy, the
 * Netherlands, Portugal, Belgium); South Korea's army club does. Clubs made
 * from a line-up have ids of the form g_<division>_<place>.
 */
export function isSecondTeam(id, edition) {
  const s = String(id);
  if (s === "2055") return false;
  if (RESERVE_CLUBS.has(s)) return true;
  const m = /^g_(.+)_(\d+)$/.exec(s);
  return !!(m && tierInEdition(TIER_BY_KEY[m[1]], edition)?.generated?.[Number(m[2])]?.reserve);
}
/** The line-up entry of a club made from one, by its id, or null. */
export function lineupClub(id, edition) {
  const m = /^g_(.+)_(\d+)$/.exec(String(id));
  return (m && tierInEdition(TIER_BY_KEY[m[1]], edition)?.generated?.[Number(m[2])]) || null;
}
export const countryTiers = (country) => ALL_TIERS.filter((t) => t.country === country);
// ── Unlicensed names ─────────────────────────────────────────────────────────
// Saves without the licence code never show a real competition brand: leagues
// become "<Country> First Division", cups "<Country> National Cup".
export const COUNTRY_ADJECTIVE = {
  England: "English", Spain: "Spanish", Germany: "German", France: "French", Italy: "Italian",
  Netherlands: "Dutch", Portugal: "Portuguese", Belgium: "Belgian", Turkey: "Turkish", Scotland: "Scottish",
  USA: "American", Brazil: "Brazilian", Argentina: "Argentine", Japan: "Japanese", "Saudi Arabia": "Saudi",
  "South Korea": "Korean",
  Greece: "Greek", Czechia: "Czech", Denmark: "Danish", Norway: "Norwegian", Austria: "Austrian", Switzerland: "Swiss", Poland: "Polish", Sweden: "Swedish", Croatia: "Croatian", Ukraine: "Ukrainian",
  Cyprus: "Cypriot", Hungary: "Hungarian", Romania: "Romanian", Azerbaijan: "Azerbaijani", Finland: "Finnish", Ireland: "Irish", Mexico: "Mexican", Colombia: "Colombian", Chile: "Chilean", Uruguay: "Uruguayan",
  Paraguay: "Paraguayan", Ecuador: "Ecuadorian", Peru: "Peruvian", Bolivia: "Bolivian", Venezuela: "Venezuelan", China: "Chinese", Australia: "Australian", UAE: "Emirati", India: "Indian",
};
const ORDINAL_WORD = ["First", "Second", "Third", "Fourth", "Fifth"];
const COUNTRY_CODE = {
  England: "ENG", Spain: "ESP", Germany: "GER", France: "FRA", Italy: "ITA", Netherlands: "NED", Portugal: "POR", Belgium: "BEL",
  Turkey: "TUR", Scotland: "SCO", USA: "USA", Brazil: "BRA", Argentina: "ARG", Japan: "JPN", "Saudi Arabia": "KSA", "South Korea": "KOR",
  Greece: "GRE", Czechia: "CZE", Denmark: "DEN", Norway: "NOR", Austria: "AUT", Switzerland: "SUI", Poland: "POL", Sweden: "SWE", Croatia: "CRO", Ukraine: "UKR", Cyprus: "CYP", Hungary: "HUN", Romania: "ROU", Azerbaijan: "AZE", Finland: "FIN",
  Ireland: "IRL", Mexico: "MEX", Colombia: "COL", Chile: "CHI", Uruguay: "URU", Paraguay: "PAR", Ecuador: "ECU", Peru: "PER", Bolivia: "BOL", Venezuela: "VEN", China: "CHN", Australia: "AUS", UAE: "UAE", India: "IND",
};
export const countryAdjective = (country) => COUNTRY_ADJECTIVE[country] || (country ? String(country) : "National");

/** "English First Division" for a tier (object or key). */
export function fictionalLeagueName(tier) {
  const t = typeof tier === "string" ? TIER_BY_KEY[tier] : tier;
  if (!t) return "National League";
  const level = t.level || 1;
  return `${countryAdjective(t.country)} ${ORDINAL_WORD[level - 1] || `${level}th`} Division`;
}

/** "ENG 1" style short label for a tier. */
export function fictionalLeagueShort(tier) {
  const t = typeof tier === "string" ? TIER_BY_KEY[tier] : tier;
  if (!t) return "";
  return `${COUNTRY_CODE[t.country] || String(t.country || "").slice(0, 3).toUpperCase()} ${t.level || 1}`;
}

/** "English National Cup" for a country. */
export const fictionalCupName = (country) => `${countryAdjective(country)} National Cup`;

export const levelLabel = (level) => (level === 1 ? "1st Division" : level === 2 ? "2nd Division" : level === 3 ? "3rd Division" : `${level}th Division`);
