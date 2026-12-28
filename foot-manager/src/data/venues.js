/**
 * venues.js — the neutral grounds: [stadium, city, country, capacity, roof?]
 * (roof: 1 = it can be closed over the pitch).
 *
 * UEFA_FINALS   the grounds UEFA has named, by competition and the year of the
 *               final; later years rotate through UEFA_POOL
 * CUP_VENUES    country → its cup finals (and semi-finals where they are on
 *               neutral ground, and play-off finals). Several: one is picked
 *               per final (Argentina: per tie, as its cup travels)
 * LEAGUE_CUP_VENUES, SUPER_CUP_VENUES   where those are played elsewhere
 */
const V = (name, city, country, capacity, roof = 0) => ({ name, city, country, capacity, ...(roof ? { roof: true } : {}) });

const WEMBLEY = V("Wembley Stadium", "London", "England", 90000);
const HAMPDEN = V("Hampden Park", "Glasgow", "Scotland", 51866);
const CARDIFF = V("Principality Stadium", "Cardiff", "Wales", 73931, 1);
const PUSKAS = V("Puskás Aréna", "Budapest", "Hungary", 67215);
const METROPOLITANO = V("Estadio Metropolitano", "Madrid", "Spain", 70460);
const ALLIANZ = V("Allianz Arena", "Munich", "Germany", 75000);
const CAMP_NOU = V("Camp Nou", "Barcelona", "Spain", 105000);
const BESIKTAS = V("Beşiktaş Park", "Istanbul", "Turkey", 42590);
const ATATURK = V("Atatürk Olympic Stadium", "Istanbul", "Turkey", 75145);
const FRANKFURT = V("Waldstadion", "Frankfurt", "Germany", 58000, 1);
const LEIPZIG = V("Red Bull Arena", "Leipzig", "Germany", 47069);
const BUCHAREST = V("Arena Națională", "Bucharest", "Romania", 55634, 1);
const BELGRADE = V("National Stadium", "Belgrade", "Serbia", 52000);
const TURIN = V("Juventus Stadium", "Turin", "Italy", 41507);
const OLIMPICO = V("Stadio Olimpico", "Rome", "Italy", 70634);
const SAN_SIRO = V("San Siro", "Milan", "Italy", 75817);
const PARIS = V("Stade de France", "Paris", "France", 80698);
const BERLIN = V("Olympiastadion", "Berlin", "Germany", 74475);
const LUZ = V("Estádio da Luz", "Lisbon", "Portugal", 68100);
const DRAGAO = V("Estádio do Dragão", "Porto", "Portugal", 50033);
const AMSTERDAM = V("Johan Cruyff ArenA", "Amsterdam", "Netherlands", 55500, 1);
const KUIP = V("De Kuip", "Rotterdam", "Netherlands", 47500);
const WARSAW = V("Stadion Narodowy", "Warsaw", "Poland", 58580, 1);
const DUBLIN = V("Aviva Stadium", "Dublin", "Ireland", 51711);
const ATHENS = V("Olympic Stadium", "Athens", "Greece", 69618);
const PIRAEUS = V("Karaiskakis Stadium", "Piraeus", "Greece", 33334);
const SEVILLE = V("Estadio de La Cartuja", "Seville", "Spain", 70000);
const COPENHAGEN = V("Parken", "Copenhagen", "Denmark", 38065, 1);
const SOLNA = V("Strawberry Arena", "Stockholm", "Sweden", 50000, 1);
const SALZBURG = V("Red Bull Arena", "Salzburg", "Austria", 30188);
const UDINE = V("Stadio Friuli", "Udine", "Italy", 25144);
const PRAGUE = V("Eden Arena", "Prague", "Czechia", 19370);
const HELSINKI = V("Olympic Stadium", "Helsinki", "Finland", 36200);
const ASTANA = V("Astana Arena", "Astana", "Kazakhstan", 30000, 1);
const BASEL = V("St. Jakob-Park", "Basel", "Switzerland", 38512);
const BRUSSELS = V("King Baudouin Stadium", "Brussels", "Belgium", 50093);
const VIENNA = V("Ernst-Happel-Stadion", "Vienna", "Austria", 50865);
const JEDDAH = V("King Abdullah Sports City", "Jeddah", "Saudi Arabia", 60241);
const RIYADH = V("Al-Awwal Park", "Riyadh", "Saudi Arabia", 26100);

export const UEFA_FINALS = {
  UCL: { 2026: PUSKAS, 2027: METROPOLITANO, 2028: ALLIANZ, 2029: CAMP_NOU },
  UEL: { 2026: BESIKTAS, 2027: FRANKFURT, 2028: BUCHAREST, 2029: BELGRADE },
  UECL: { 2026: LEIPZIG, 2027: BESIKTAS, 2028: TURIN, 2029: PUSKAS },
  UEFA: { 2025: UDINE, 2026: SALZBURG, 2027: AMSTERDAM, 2028: ASTANA },
};
export const UEFA_POOL = {
  UCL: [WEMBLEY, PARIS, SAN_SIRO, METROPOLITANO, ALLIANZ, OLIMPICO, ATATURK, LUZ, PUSKAS, BERLIN, CAMP_NOU, CARDIFF],
  UEL: [DUBLIN, SEVILLE, AMSTERDAM, FRANKFURT, WARSAW, BASEL, SOLNA, DRAGAO, VIENNA, BUCHAREST, HAMPDEN, KUIP],
  UECL: [PRAGUE, ATHENS, PIRAEUS, COPENHAGEN, LEIPZIG, TURIN, BRUSSELS, HELSINKI, SALZBURG, BELGRADE],
  UEFA: [HELSINKI, PIRAEUS, WARSAW, COPENHAGEN, SALZBURG, BASEL, BELGRADE, DUBLIN, UDINE, PRAGUE],
};

const ARGENTINA = [
  V("Estadio Mario Alberto Kempes", "Córdoba", "Argentina", 57000), V("Estadio Único Madre de Ciudades", "Santiago del Estero", "Argentina", 30000),
  V("Estadio Malvinas Argentinas", "Mendoza", "Argentina", 42500), V("Estadio San Juan del Bicentenario", "San Juan", "Argentina", 25286),
  V("Estadio Único Diego Armando Maradona", "La Plata", "Argentina", 53000), V("Estadio José María Minella", "Mar del Plata", "Argentina", 35180),
  V("Estadio Padre Ernesto Martearena", "Salta", "Argentina", 20408), V("Estadio Marcelo Bielsa", "Rosario", "Argentina", 42000),
];
const BRASILIA = V("Estádio Mané Garrincha", "Brasília", "Brazil", 72788);

export const CUP_VENUES = {
  England: [WEMBLEY], Scotland: [HAMPDEN], Spain: [SEVILLE], Germany: [BERLIN], France: [PARIS], Italy: [OLIMPICO], Netherlands: [KUIP], Belgium: [BRUSSELS],
  Portugal: [V("Estádio Nacional do Jamor", "Lisbon", "Portugal", 37593)],
  Turkey: [ATATURK, V("Corendon Airlines Park", "Antalya", "Turkey", 32537), V("Gaziantep Stadium", "Gaziantep", "Turkey", 35502)],
  Greece: [ATHENS, V("Panthessaliko Stadium", "Volos", "Greece", 22700)], Cyprus: [V("GSP Stadium", "Nicosia", "Cyprus", 22859), V("Alphamega Stadium", "Limassol", "Cyprus", 10700)],
  Czechia: [PRAGUE, V("Andrův stadion", "Olomouc", "Czechia", 12483)], Denmark: [COPENHAGEN], Norway: [V("Ullevaal Stadion", "Oslo", "Norway", 27200)], Sweden: [SOLNA],
  Finland: [HELSINKI], Austria: [V("Wörthersee Stadion", "Klagenfurt", "Austria", 32000)], Switzerland: [V("Stadion Wankdorf", "Bern", "Switzerland", 31500)],
  Poland: [WARSAW], Croatia: [V("Aldo Drosina", "Pula", "Croatia", 9921), V("Opus Arena", "Osijek", "Croatia", 13005)], Ireland: [DUBLIN],
  Ukraine: [V("Arena Lviv", "Lviv", "Ukraine", 34915), V("Tsentralnyi Stadion", "Zhytomyr", "Ukraine", 5928)], Hungary: [PUSKAS],
  Romania: [BUCHAREST, V("Stadionul Municipal", "Sibiu", "Romania", 12363)], Azerbaijan: [V("Tofiq Bahramov Stadium", "Baku", "Azerbaijan", 31200)],
  Serbia: [BELGRADE],
  Brazil: [BRASILIA, V("Maracanã", "Rio de Janeiro", "Brazil", 78838), V("Arena Fonte Nova", "Salvador", "Brazil", 47907), V("Castelão", "Fortaleza", "Brazil", 63903)],
  Argentina: ARGENTINA,
  Chile: [V("Estadio Nacional", "Santiago", "Chile", 48665), V("Estadio Ester Roa", "Concepción", "Chile", 30448), V("Estadio Sausalito", "Viña del Mar", "Chile", 22360)],
  Uruguay: [V("Estadio Centenario", "Montevideo", "Uruguay", 60235)], Paraguay: [V("Defensores del Chaco", "Asunción", "Paraguay", 42354)],
  Ecuador: [V("Estadio Olímpico Atahualpa", "Quito", "Ecuador", 35258)], Peru: [V("Estadio Nacional", "Lima", "Peru", 43086)],
  Venezuela: [V("Estadio Olímpico de la UCV", "Caracas", "Venezuela", 23940), V("Estadio Metropolitano", "Mérida", "Venezuela", 42200)],
  Colombia: [V("Estadio El Campín", "Bogotá", "Colombia", 39512), V("Estadio Centenario", "Armenia", "Colombia", 23500)],
  Bolivia: [V("Estadio Félix Capriles", "Cochabamba", "Bolivia", 32000)],
  Mexico: [V("Estadio Azteca", "Mexico City", "Mexico", 87500), V("Dignity Health Sports Park", "Los Angeles", "USA", 27000)],
  USA: [V("Mercedes-Benz Stadium", "Atlanta", "USA", 71000, 1)],
  Japan: [V("Japan National Stadium", "Tokyo", "Japan", 67750)], "South Korea": [V("Seoul World Cup Stadium", "Seoul", "South Korea", 66704), V("Daejeon World Cup Stadium", "Daejeon", "South Korea", 40535)],
  "Saudi Arabia": [JEDDAH], UAE: [V("Mohammed bin Zayed Stadium", "Abu Dhabi", "UAE", 42056), V("Zabeel Stadium", "Dubai", "UAE", 8439)],
  China: [V("Suzhou Olympic Stadium", "Suzhou", "China", 45000), V("Workers' Stadium", "Beijing", "China", 68000)],
  India: [V("Kalinga Stadium", "Bhubaneswar", "India", 15000), V("Salt Lake Stadium", "Kolkata", "India", 68000)],
  Australia: [V("Lakeside Stadium", "Melbourne", "Australia", 12000), V("Allianz Stadium", "Sydney", "Australia", 42500)],
};

export const LEAGUE_CUP_VENUES = {
  Portugal: [V("Estádio Dr. Magalhães Pessoa", "Leiria", "Portugal", 23888)],
};

/** by: the calendar year it is played in, when that one is somewhere else. */
export const SUPER_CUP_VENUES = {
  England: { venues: [WEMBLEY], by: { 2026: CARDIFF } },
  Spain: { venues: [JEDDAH], by: { 2027: V("RAMS Park", "Istanbul", "Turkey", 53978) } },
  Italy: { venues: [RIYADH] },
  France: { venues: [V("Stadium 974", "Doha", "Qatar", 40000), V("Jaber Al-Ahmad Stadium", "Kuwait City", "Kuwait", 60000)] },
  Germany: { venues: [LEIPZIG, FRANKFURT, BERLIN] },
  Netherlands: { venues: [AMSTERDAM, KUIP] },
  Portugal: { venues: [V("Estádio Algarve", "Faro", "Portugal", 30305), V("Estádio Municipal", "Coimbra", "Portugal", 29622)] },
  Turkey: { venues: [ATATURK] },
  Brazil: { venues: [BRASILIA] },
  Argentina: { venues: [ARGENTINA[4], ARGENTINA[1], ARGENTINA[3]] },
  "Saudi Arabia": { venues: [V("Prince Sultan bin Abdulaziz Stadium", "Abha", "Saudi Arabia", 20000)] },
};
