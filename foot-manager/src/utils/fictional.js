/**
 * fictional.js
 *
 * Unlicensed mode: without the licence code no real brand is shown. Clubs
 * become "<place> <colour>" names in the style of old football games
 * (Tottenham → "London White", Arsenal → "London Red", Liverpool →
 * "Merseyside Red"), players get names generated from name pools that fit
 * their nationality, and real logos are replaced by generated crests.
 * Entering the licence code on the new-game screen keeps the real names and
 * logos for that save.
 *
 * Everything is deterministic: the same real name always gives the same
 * fictional one, so a save (and every screen that re-derives a name) agrees
 * with itself. Bulk helpers (fictionalizeTeamRows / uniqueTeamName) also keep
 * names unique inside a league / the world.
 */
import { poolFor, MIXED_POOL } from "../data/namePools";

export const REAL_DATA_CODE = "SPORTSHEART";

export const isRealDataCode = (code) =>
  String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "") === REAL_DATA_CODE;

export function hashStr(s) {
  let h = 2166136261;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const stripAccents = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[øØ]/g, "o")
    .replace(/ß/g, "ss")
    .replace(/[æÆ]/g, "ae")
    .replace(/[łŁ]/g, "l")
    .replace(/[ıİ]/g, "i")
    .replace(/[đĐ]/g, "d");

const norm = (s) =>
  stripAccents(s)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// ── Club names ───────────────────────────────────────────────────────────────
// Words that carry no place information (prefixes, suffixes, nicknames)
const DROP = new Set(
  (
    "fc afc cf sc ac as ss us ud cd rc rcd sd ca cp ad ce cs sk fk bk if ik kv kaa krc rsc kvc vv sv vfb vfl tsv tsg ssv fsv msv rb red bull real club de del la las los el le les da do dos di of the and y e " +
    "city united utd town county rovers wanderers athletic athletico atletico sporting olympique olympic racing deportivo calcio borussia eintracht dynamo dinamo inter internacional fortuna hotspur albion rangers " +
    "stade union ii b u21 u23 sad saf esporte clube futebol football soccer futbol sociedad juniors academy sl gd jk spor ogc fco sm lb asd uc foot fbc ec bsc ifk aif hd sfc al ksv fcv ksc royal fotboll fotball " +
    "boldklub il ff aa vfr gymnastikforening fodbold"
  ).split(" "),
);

/** The place part of a club name by elimination ("Wolverhampton Wanderers" → "Wolverhampton"). */
function placeOf(name) {
  const words = stripAccents(name)
    .replace(/[.]/g, " ")
    .split(/[\s\-/]+/)
    .filter(Boolean)
    .filter((w) => !DROP.has(w.toLowerCase()) && !/^\d+$/.test(w) && w.length > 1);
  return words
    .slice(0, 2)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/*
 * Curated places (and colours) for clubs whose name is a nickname, a district
 * or a brand rather than a neutral town: "key=Place:Colour". Keys are the
 * normalised club name (or its place part). Colour is optional.
 */
const CURATED_SRC = `
arsenal=London:Red;tottenham=London:White;tottenham hotspur=London:White;chelsea=London:Blue;west ham=East London:Claret;crystal palace=South London:Blue;fulham=West London:White;brentford=West London:Red;
qpr=Shepherd's Bush:Blue;queens park=Shepherd's Bush:Blue;charlton=South London:Red;millwall=Docklands:Navy;leyton orient=East London:Red;wimbledon=Southwest London:Blue;barnet=North London:Amber;bromley=Kent:Black;
manchester city=Manchester:Sky;manchester united=Manchester:Red;liverpool=Merseyside:Red;everton=Merseyside:Blue;tranmere=Wirral:White;aston villa=Birmingham:Claret;birmingham=Birmingham:Blue;
wolves=Black Country:Gold;wolverhampton=Black Country:Gold;west brom=West Midlands:Navy;west bromwich=West Midlands:Navy;walsall=West Midlands:Red;newcastle=Tyneside:Black;sunderland=Wearside:Red;
nottingham forest=Nottingham:Red;notts=Nottingham:Black;leeds=West Yorkshire:White;brighton=Sussex:Blue;brighton hove=Sussex:Blue;bournemouth=Dorset:Red;burnley=Lancashire:Claret;
sheffield wed=Sheffield:Blue;sheffield wednesday=Sheffield:Blue;sheffield=Sheffield:Red;port vale=Burslem:White;preston north=Preston:White;preston north end=Preston:White;milton keynes=Buckinghamshire:White;milton keynes dons=Buckinghamshire:White;
crewe alexandra=Cheshire:Red;accrington stanley=Accrington:Red;wycombe=Buckinghamshire:Navy;stevenage=Hertfordshire:White;watford=Hertfordshire:Yellow;
real madrid=Madrid:White;atletico madrid=Madrid:Red;atletico de madrid=Madrid:Red;rayo vallecano=Vallecas:White;getafe=South Madrid:Blue;leganes=South Madrid:White;alcorcon=Southwest Madrid:Yellow;
barcelona=Catalonia:Claret;fc barcelona=Catalonia:Claret;espanyol=Barcelona:Blue;girona=Girona:Red;athletic bilbao=Bilbao:Red;athletic club=Bilbao:Red;real sociedad=San Sebastian:Blue;real sociedad de futbol b=San Sebastian:Navy;
real betis=Seville:Green;betis=Seville:Green;sevilla=Seville:White;celta vigo=Vigo:Sky;osasuna=Pamplona:Red;alaves=Vitoria:Blue;levante=Valencia:Claret;valencia=Valencia:White;villarreal=Castellon:Yellow;
mallorca=Majorca:Red;las palmas=Gran Canaria:Yellow;deportivo la coruna=A Coruna:Blue;real sporting de gijon=Gijon:Red;racing santander=Cantabria:Green;cultural leonesa=Leon:White;mirandes=Miranda:Red;
hercules=Alicante:Blue;gimnastic tarragona=Tarragona:Red;gimnastic de tarragona=Tarragona:Red;eldense=Elda:Blue;
bayern munich=Munich:Red;fc bayern munchen=Munich:Red;bayern munchen=Munich:Red;munchen=Munich:Sky;1860 munchen=Munich:Sky;borussia dortmund=Dortmund:Yellow;dortmund=Dortmund:Yellow;bayer leverkusen=Leverkusen:Black;bayer 04 leverkusen=Leverkusen:Black;
leipzig=Leipzig:White;rb leipzig=Leipzig:White;hoffenheim=Kraichgau:Blue;werder bremen=Bremen:Green;hamburger=Hamburg:White;hamburger sv=Hamburg:White;st pauli=Hamburg:Brown;union berlin=Berlin:Red;hertha berlin=Berlin:Blue;
schalke=Gelsenkirchen:Blue;holstein kiel=Kiel:Blue;preussen munster=Munster:Green;greuther furth=Furth:Green;karlsruher=Karlsruhe:Blue;arminia bielefeld=Bielefeld:Blue;hansa rostock=Rostock:Blue;
rot weiss=Essen:Red;rot weiss essen=Essen:Red;jahn regensburg=Regensburg:Red;wehen wiesbaden=Wiesbaden:Red;alemannia aachen=Aachen:Yellow;waldhof mannheim=Mannheim:Blue;erzgebirge aue=Aue:Violet;energie cottbus=Cottbus:Red;viktoria koln=Cologne:Red;
koln=Cologne:White;1 fc koln=Cologne:White;monchengladbach=Monchengladbach:Black;borussia monchengladbach=Monchengladbach:Black;
psg=Paris:Navy;paris saint germain=Paris:Navy;paris=Paris:Sky;paris fc=Paris:Sky;red star=Saint-Ouen:Green;stade rennais=Rennes:Red;rennais=Rennes:Red;olympique de marseille=Marseille:White;monaco=Monaco:Red;as monaco=Monaco:Red;
lyon=Lyon:White;olympique lyonnais=Lyon:White;nice=Nice:Red;lille=Lille:Red;lens=Lens:Yellow;le havre=Le Havre:Sky;havre=Le Havre:Sky;le mans=Le Mans:Red;mans=Le Mans:Red;stade briochin=Saint-Brieuc:Red;briochin=Saint-Brieuc:Red;
le puy foot 43=Le Puy:Green;puy=Le Puy:Green;paris 13 atletico=Paris:Blue;sporting club bastia=Bastia:Blue;bastia=Bastia:Blue;quevilly rouen=Rouen:Red;
inter milan=Milan:Blue;inter=Milan:Blue;internazionale=Milan:Blue;ac milan=Milan:Red;milan=Milan:Red;juventus=Turin:Black;torino=Turin:Claret;as roma=Rome:Claret;roma=Rome:Claret;lazio=Rome:Sky;napoli=Naples:Sky;
atalanta=Bergamo:Blue;fiorentina=Florence:Purple;sampdoria=Genoa:Blue;genoa=Genoa:Claret;hellas verona=Verona:Yellow;virtus verona=Verona:White;udinese=Udine:Black;sassuolo=Emilia:Green;cremonese=Cremona:Red;
inter u23=Milan:Navy;alcione milano=Milan:Orange;juve stabia=Castellammare:Yellow;virtus entella=Chiavari:Blue;reggiana=Reggio Emilia:Claret;carrarese=Carrara:Yellow;sudtirol=Bolzano:Red;
giana erminio=Gorgonzola:Yellow;arzignano valchiampo=Arzignano:Yellow;albinoleffe=Bergamo:Navy;pro vercelli=Vercelli:White;aurora pro patria=Busto Arsizio:Blue;pro patria=Busto Arsizio:Blue;dolomiti bellunesi=Belluno:Green;triestina=Trieste:Red;cittadella=Padua:Claret;
psv=Eindhoven:Red;feyenoord=Rotterdam:Red;ajax=Amsterdam:Red;az alkmaar=Alkmaar:Red;twente=Enschede:Red;nec nijmegen=Nijmegen:Red;sparta rotterdam=Rotterdam:White;go ahead eagles=Deventer:Red;go ahead=Deventer:Red;
fortuna sittard=Sittard:Yellow;heracles almelo=Almelo:Black;nac breda=Breda:Yellow;excelsior=Kralingen:Red;pec zwolle=Zwolle:Blue;telstar=Velsen:White;
sporting cp=Lisbon:Green;sporting=Lisbon:Green;benfica=Lisbon:Red;sl benfica=Lisbon:Red;porto=Porto:Blue;fc porto=Porto:Blue;sporting clube de braga=Braga:Red;braga=Braga:Red;santa clara=Azores:Red;rio ave=Vila do Conde:Green;
casa pia=Lisbon:Black;famalicao=Famalicao:Blue;avs=Vila das Aves:Red;avs futebol sad=Vila das Aves:Red;moreirense=Moreira:Green;estoril praia=Estoril:Yellow;vitoria sc=Guimaraes:White;gil vicente=Barcelos:Red;
cd nacional=Madeira:Black;estrela amadora=Amadora:Red;
club brugge=Bruges:Blue;cercle brugge=Bruges:Green;genk=Limburg:Blue;union saint gilloise=Brussels:Yellow;saint gilloise=Brussels:Yellow;anderlecht=Brussels:Purple;gent=Ghent:Blue;standard liege=Liege:Red;standard de liege=Liege:Red;
oud heverlee=Leuven:White;oud heverlee leuven=Leuven:White;charleroi=Charleroi:Black;westerlo=Westerlo:Yellow;mechelen=Mechelen:Yellow;antwerp=Antwerp:Red;dender eh=Dender:Blue;truidense=Sint-Truiden:Yellow;sint truidense=Sint-Truiden:Yellow;raal louviere=La Louviere:Green;zulte waregem=Waregem:Red;
galatasaray=Istanbul:Red;fenerbahce=Istanbul:Yellow;besiktas=Istanbul:Black;medipol basaksehir=Istanbul:Orange;basaksehir=Istanbul:Orange;kasimpasa=Istanbul:Navy;eyupspor=Istanbul:Purple;fatih karagumruk=Istanbul:Red;
trabzonspor=Trabzon:Claret;samsunspor=Samsun:Red;caykur rizespor=Rize:Green;kocaelispor=Kocaeli:Green;antalyaspor=Antalya:Red;alanyaspor=Alanya:Orange;genclerbirligi=Ankara:Red;goztepe=Izmir:Yellow;konyaspor=Konya:Green;kayserispor=Kayseri:Yellow;
celtic=Glasgow:Green;rangers=Glasgow:Blue;hearts=Edinburgh:Claret;hibernian=Edinburgh:Green;dundee united=Dundee:Orange;dundee united fc=Dundee:Orange;dundee=Dundee:Navy;dundee fc=Dundee:Navy;st mirren=Paisley:Black;livingston=West Lothian:Yellow;
inter miami=Miami:Pink;portland timbers=Portland:Green;los angeles fc=Los Angeles:Black;angeles=Los Angeles:Black;la galaxy=Los Angeles:White;galaxy=Los Angeles:White;new england revolution=New England:Navy;columbus crew=Columbus:Yellow;
vancouver whitecaps=Vancouver:White;seattle sounders=Seattle:Green;san jose earthquakes=San Jose:Blue;houston dynamo=Houston:Orange;sporting kansas city=Kansas City:Sky;kansas=Kansas City:Sky;real salt lake=Salt Lake:Claret;salt lake=Salt Lake:Claret;
colorado rapids=Colorado:Claret;dc=Washington:Black;dc united=Washington:Black;new york red bulls=New Jersey:Red;new york city fc=New York:Sky;new york city=New York:Sky;chicago fire=Chicago:Red;montreal=Montreal:Blue;cf montreal=Montreal:Blue;
flamengo=Rio:Red;fluminense=Rio:Claret;botafogo=Rio:Black;vasco da gama=Rio:White;vasco gama=Rio:White;palmeiras=Sao Paulo:Green;corinthians=Sao Paulo:White;sao paulo=Sao Paulo:Red;santos=Santos:White;
atletico mineiro=Belo Horizonte:Black;mineiro=Belo Horizonte:Black;cruzeiro=Belo Horizonte:Blue;internacional=Porto Alegre:Red;gremio=Porto Alegre:Sky;bahia=Salvador:Blue;vitoria=Salvador:Red;
red bull bragantino=Braganca:Red;bragantino=Braganca:Red;ceara=Fortaleza:Black;fortaleza=Fortaleza:Blue;juventude=Caxias:Green;sport recife=Recife:Red;mirassol=Mirassol:Yellow;
river plate=Buenos Aires:White;boca juniors=Buenos Aires:Blue;boca=Buenos Aires:Blue;racing club=Avellaneda:Sky;independiente=Avellaneda:Red;velez sarsfield=Liniers:White;huracan=Parque Patricios:White;san lorenzo=Boedo:Blue;san lorenzo de almagro=Boedo:Blue;
argentinos juniors=La Paternal:Red;argentinos=La Paternal:Red;estudiantes de la plata=La Plata:Red;estudiantes plata=La Plata:Red;gimnasia y esgrima la plata=La Plata:Navy;gimnasia esgrima=La Plata:Navy;
rosario central=Rosario:Yellow;newell s old boys=Rosario:Red;newell s old=Rosario:Red;talleres=Cordoba:Blue;belgrano de cordoba=Cordoba:Sky;belgrano cordoba=Cordoba:Sky;instituto atletico central cordoba=Cordoba:Red;instituto central=Cordoba:Red;
central cordoba sde=Santiago del Estero:Black;central cordoba=Santiago del Estero:Black;godoy cruz=Mendoza:Blue;independiente rivadavia=Mendoza:Navy;tigre=Victoria:Blue;defensa y justicia=Varela:Green;defensa justicia=Varela:Green;
club atletico union=Santa Fe:Red;atletico tucuman=Tucuman:Sky;tucuman=Tucuman:Sky;barracas central=Barracas:Red;aldosivi=Mar del Plata:Green;platense=Vicente Lopez:Brown;sarmiento=Junin:Green;san martin=San Juan:Green;club atletico san martin=San Juan:Green;riestra=Bajo Flores:Black;deportivo riestra=Bajo Flores:Black;
vissel kobe=Kobe:Claret;sanfrecce hiroshima=Hiroshima:Purple;kashima antlers=Kashima:Red;machida zelvia=Machida:Blue;urawa red diamonds=Saitama:Red;urawa diamonds=Saitama:Red;kashiwa reysol=Kashiwa:Yellow;kawasaki frontale=Kawasaki:Sky;
gamba osaka=Osaka:Blue;cerezo osaka=Osaka:Pink;kyoto sanga=Kyoto:Purple;tokyo=Tokyo:Blue;fc tokyo=Tokyo:Blue;tokyo verdy=Tokyo:Green;yokohama f marinos=Yokohama:Blue;yokohama marinos=Yokohama:Blue;yokohama=Yokohama:Sky;yokohama fc=Yokohama:Sky;
nagoya grampus=Nagoya:Red;avispa fukuoka=Fukuoka:Blue;shimizu s pulse=Shizuoka:Orange;shimizu pulse=Shizuoka:Orange;fagiano okayama=Okayama:Red;shonan bellmare=Hiratsuka:Green;albirex niigata=Niigata:Orange;
al ittihad=Jeddah:Yellow;ittihad=Jeddah:Yellow;al ahli=Jeddah:Green;ahli=Jeddah:Green;al ahli sfc=Jeddah:Green;al hilal=Riyadh:Blue;hilal=Riyadh:Blue;al nassr=Riyadh:Yellow;nassr=Riyadh:Yellow;al shabab=Riyadh:White;shabab=Riyadh:White;
al riyadh=Riyadh:Red;riyadh=Riyadh:Red;al qadsiah=Khobar:Red;qadsiah=Khobar:Red;neom=Tabuk:Blue;al khaleej=Saihat:Green;khaleej=Saihat:Green;al ettifaq=Dammam:Green;ettifaq=Dammam:Green;al taawoun=Buraidah:Yellow;taawoun=Buraidah:Yellow;
al fayha=Majmaah:Orange;fayha=Majmaah:Orange;al akhdoud saudi club=Najran:Green;akhdoud saudi=Najran:Green;damac=Khamis Mushait:Red;al kholood=Ar Rass:Red;kholood=Ar Rass:Red;al fateh=Al-Hasa:Blue;fateh=Al-Hasa:Blue;al najma=Unaizah:Blue;najma=Unaizah:Blue;al hazem=Ar Rass:Yellow;hazem=Ar Rass:Yellow;
ulsan=Ulsan:Blue;ulsan hd=Ulsan:Blue;daejeon citizen=Daejeon:Purple;gimcheon sangmu=Gimcheon:Red;jeonbuk hyundai motors=Jeonju:Green;jeonbuk hyundai=Jeonju:Green;pohang steelers=Pohang:Red;jeju=Jeju:Orange;
olympiacos=Piraeus:Red;paok=Thessaloniki:Black;panathinaikos=Athens:Green;aek athens=Athens:Yellow;
red bull salzburg=Salzburg:Red;salzburg=Salzburg:Red;sturm graz=Graz:Black;grazer ak=Graz:Red;lask linz=Linz:Black;lask=Linz:Black;blau weiss linz=Linz:Blue;rapid=Vienna:Green;sk rapid=Vienna:Green;rapid wien=Vienna:Green;austria wien=Vienna:Purple;wsg tirol=Tyrol:Green;rheindorf altach=Vorarlberg:Black;
dinamo zagreb=Zagreb:Blue;zagreb=Zagreb:Blue;hajduk split=Split:White;slavia praha=Prague:Red;slavia prague=Prague:Red;sparta praha=Prague:Claret;sparta prague=Prague:Claret;viktoria plzen=Pilsen:Red;
brondby=Copenhagen:Yellow;brondby if=Copenhagen:Yellow;kobenhavn=Copenhagen:White;fc kobenhavn=Copenhagen:White;fc copenhagen=Copenhagen:White;copenhagen=Copenhagen:White;midtjylland=Herning:Black;fc midtjylland=Herning:Black;nordsjaelland=Farum:Red;
aarhus=Aarhus:White;agf aarhus=Aarhus:White;sonderjyske fodbold=Haderslev:Sky;
rosenborg=Trondheim:White;viking=Stavanger:Blue;viking fk=Stavanger:Blue;molde=Molde:Blue;molde fk=Molde:Blue;bodo glimt=Bodo:Yellow;brann=Bergen:Red;valerenga=Oslo:Blue;kfum kameratene=Oslo:Black;hamarkameratene=Hamar:Blue;
legia warszawa=Warsaw:Green;legia warsaw=Warsaw:Green;lech poznan=Poznan:Blue;rakow czestochowa=Czestochowa:Red;jagiellonia bialystok=Bialystok:Yellow;pogon szczecin=Szczecin:Claret;widzew lodz=Lodz:Red;gornik zabrze=Zabrze:Blue;cracovia=Krakow:Red;
bohemian=Dublin:Red;shamrock=Dublin:Green;shamrock rovers=Dublin:Green;st patrick s=Dublin:Red;shelbourne=Dublin:Red;
universitatea craiova=Craiova:Blue;rapid bucuresti=Bucharest:Claret;bucuresti=Bucharest:Red;dinamo bucuresti=Bucharest:Red;fcsb=Bucharest:Red;cfr cluj=Cluj:Claret;universitatea cluj=Cluj:White;
ifk goteborg=Gothenburg:Blue;goteborg=Gothenburg:Blue;malmo=Malmo:Sky;malmo ff=Malmo:Sky;aik=Stockholm:Black;hammarby=Stockholm:Green;djurgardens=Stockholm:Blue;djurgarden=Stockholm:Blue;elfsborg=Boras:Yellow;if elfsborg=Boras:Yellow;
hacken=Gothenburg:Yellow;gais=Gothenburg:Green;brommapojkarna=Stockholm:Red;
grasshopper zurich=Zurich:Blue;grasshopper club zurich=Zurich:Blue;zurich=Zurich:White;young boys=Bern:Yellow;servette=Geneva:Claret;basel=Basel:Red;lugano=Lugano:Black;st gallen=St. Gallen:Green;
ferencvarosi torna club=Budapest:Green;ferencvaros=Budapest:Green;qarabag=Agdam:Black;qarabag fk=Agdam:Black;apoel=Nicosia:Yellow;apoel fc=Nicosia:Yellow;pafos=Paphos:Blue;hjk helsinki=Helsinki:Blue;
dynamo kyiv=Kyiv:White;shakhtar donetsk=Donetsk:Orange;red star belgrade=Belgrade:Red;partizan=Belgrade:Black;ludogorets=Razgrad:Green;young boys bern=Bern:Yellow;maccabi tel aviv=Tel Aviv:Yellow;maccabi haifa=Haifa:Green;
celje=Celje:Yellow;kairat almaty=Almaty:Yellow;sheriff tiraspol=Tiraspol:Yellow;zrinjski mostar=Mostar:Red;shkendija=Tetovo:Red;noah=Yerevan:Black;ballkani=Suhareka:Orange;vikingur reykjavik=Reykjavik:Red;drita=Gjilan:Blue;lincoln red imps=Gibraltar:Red;
slovan bratislava=Bratislava:Sky;agf=Aarhus:White
`;

const CURATED = Object.fromEntries(
  CURATED_SRC.split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [k, v] = x.split("=");
      const [place, colour] = (v || "").split(":");
      return [norm(k), { place: place.trim(), colour: colour ? colour.trim() : null }];
    }),
);

// Colour words from a kit colour
const COLOUR_WORDS = ["Red", "Blue", "White", "Green", "Yellow", "Black", "Sky", "Claret", "Navy", "Orange", "Purple", "Gold", "Amber", "Grey", "Pink", "Maroon", "Teal", "Violet", "Brown"];

export function colourWord(hex) {
  const h = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(h)) return null;
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (d) {
    if (max === r) hue = 60 * (((g - b) / d) % 6);
    else if (max === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
  }
  if (hue < 0) hue += 360;
  if (l > 0.9 || (s < 0.18 && l > 0.72)) return "White";
  if (l < 0.12) return "Black";
  if (s < 0.15) return l < 0.3 ? "Black" : "Grey";
  if (hue < 12 || hue >= 345) return l < 0.33 ? "Claret" : l > 0.72 ? "Pink" : "Red";
  if (hue < 40) return l < 0.33 ? "Brown" : "Orange";
  if (hue < 52) return l < 0.4 ? "Brown" : "Amber";
  if (hue < 70) return l < 0.35 ? "Gold" : "Yellow";
  if (hue < 165) return "Green";
  if (hue < 195) return l > 0.6 ? "Sky" : "Teal";
  if (hue < 250) return l > 0.64 ? "Sky" : l < 0.28 ? "Navy" : "Blue";
  if (hue < 290) return "Purple";
  return l < 0.35 ? "Claret" : "Pink";
}

const titleCase = (s) => s.replace(/(^|[\s-])([a-z])/g, (m) => m.toUpperCase());

/** Reserve / youth sides keep a marker ("Madrid White B"). */
function reserveSuffix(name) {
  const n = norm(name);
  if (/\b(ii|b)$/.test(n) || /\bcastilla\b/.test(n)) return " B";
  if (/\bu23\b|\bu21\b/.test(n)) return " U23";
  if (/\b(atletico|deportivo)$/.test(n) && /^(sevilla|betis)/.test(n)) return " B";
  return "";
}

function baseOf(name) {
  const n = norm(name)
    .replace(/\b(ii|b|u23|u21|castilla)$/g, "")
    .replace(/^(sevilla) atletico$/, "$1")
    .replace(/^(betis) deportivo$/, "$1")
    .trim();
  return n;
}

/** Place + colour parts for a real club name (colour from the kit when given). */
export function fakeClubParts(name, color) {
  const base = baseOf(name);
  const cur = CURATED[base] || CURATED[norm(placeOf(base))] || CURATED[norm(name)];
  const place = cur?.place || placeOf(base) || placeOf(name) || "United";
  const colour = cur?.colour || colourWord(color) || COLOUR_WORDS[hashStr(`${base}|colour`) % 8];
  return { place: titleCase(place), colour, suffix: reserveSuffix(name) };
}

/**
 * "Tottenham Hotspur" → "London White". `color` (kit hex) picks the colour
 * word for clubs that aren't curated; without it the name is still stable.
 */
export function fakeTeamName(name, color) {
  if (!name) return name;
  const { place, colour, suffix } = fakeClubParts(name, color);
  return `${place} ${colour}${suffix}`;
}

const DIRECTIONS = ["North", "South", "East", "West", "Central"];
const EXTRA = ["Athletic", "Rovers", "Borough", "Wanderers", "Albion", "Sporting", "Stars", "Victoria"];

/**
 * A fictional name that isn't in `taken` (a Set of names, updated): the
 * plain "<place> <colour>" first, then the away colour, a compass point, or
 * a club word the real name doesn't use.
 */
export function uniqueTeamName(name, color, away, taken) {
  const first = fakeTeamName(name, color);
  if (!taken) return first;
  const { place, colour, suffix } = fakeClubParts(name, color);
  const realWords = new Set(norm(name).split(" "));
  const awayWord = colourWord(away);
  const options = [first];
  if (awayWord && awayWord !== colour) options.push(`${place} ${colour} & ${awayWord}${suffix}`);
  const h = hashStr(norm(name));
  for (let i = 0; i < EXTRA.length; i++) {
    const w = EXTRA[(h + i) % EXTRA.length];
    if (!realWords.has(w.toLowerCase())) options.push(`${place} ${colour} ${w}${suffix}`);
  }
  if (!place.split(" ").some((w) => DIRECTIONS.includes(w))) for (const d of DIRECTIONS) options.push(`${d} ${place} ${colour}${suffix}`);
  let pick = options.find((o) => !taken.has(o));
  for (let k = 2; !pick; k++) if (!taken.has(`${first} ${k}`)) pick = `${first} ${k}`;
  taken.add(pick);
  return pick;
}

/** Short names / initials follow the fictional name ("London White" → "LOW"). */
export function fakeShortName(fakeName, realShort) {
  if (!fakeName) return realShort;
  const words = stripAccents(fakeName)
    .replace(/[^A-Za-z& ]/g, " ")
    .split(" ")
    .filter((w) => w && w !== "&");
  if (!words.length) return realShort;
  const last = words[words.length - 1];
  const placeWords = words.slice(0, -1);
  if (!placeWords.length) return last.slice(0, 3).toUpperCase();
  const tag = placeWords.length >= 2 ? placeWords.map((w) => w[0]).join("").slice(0, 2) : placeWords[0].slice(0, 2);
  return (tag + last[0]).toUpperCase();
}

// ── Player names ─────────────────────────────────────────────────────────────
const SUFFIX = /^(jr\.?|j[uú]nior|sr\.?|filho|neto|ii|iii|iv)$/i;

/**
 * A player name generated from his nationality's name pool, seeded by the
 * real surname (so "B. Saka" and "Bukayo Saka" agree): "B. Saka" → "J. Holmes".
 * The output keeps the real name's shape (initial + surname, full name, or a
 * single name).
 */
// (pure, and asked for the same few thousand players by every world replay and awards race)
const FAKE_NAMES = new Map();
export function fakePlayerName(name, nationality) {
  if (!name) return name;
  const key = `${name}|${nationality || ""}`;
  const hit = FAKE_NAMES.get(key);
  if (hit !== undefined) return hit;
  const p = fakePlayerParts(name, nationality);
  const out = p.single ? p.last : p.initialOnly ? `${p.given[0]}. ${p.last}` : `${p.given} ${p.last}`;
  if (FAKE_NAMES.size > 40000) FAKE_NAMES.clear();
  FAKE_NAMES.set(key, out);
  return out;
}

/** Generated { given, last } for a real name, plus the shape of that name. */
export function fakePlayerParts(name, nationality) {
  const parts = String(name).trim().split(/\s+/);
  const core = parts.filter((w) => !SUFFIX.test(w));
  const words = core.length ? core : parts;
  const surname = words[words.length - 1];
  const first = words.length > 1 ? words[0] : "";
  const pool = nationality ? poolFor(nationality) : MIXED_POOL;
  const key = norm(surname);
  let h = hashStr(`${key}|last`);
  let last = pool.last[h % pool.last.length];
  if (norm(last) === key) last = pool.last[(h + 1) % pool.last.length];
  const initial = norm(first)[0] || "";
  const fh = hashStr(`${key}|${initial}|first`);
  let given = pool.first[fh % pool.first.length];
  const initialOnly = /^[A-Za-zÀ-ÿ]\.$/.test(first);
  if (!initialOnly && norm(given) === norm(first)) given = pool.first[(fh + 1) % pool.first.length];
  return { given, last, single: words.length === 1, initialOnly };
}

/** Older name tweak, kept for callers that only need a light disguise. */
export function mutateWord(word) {
  return word;
}

// ── Rows ─────────────────────────────────────────────────────────────────────
/**
 * Apply unlicensed naming to a raw DB team row. Generated clubs (tiers the
 * database doesn't cover) carry real club names too, so they get fictional
 * names as well — the same names world.js gives them in the World view.
 * Idempotent: a row that already has `real_name` is returned unchanged.
 * Pass `taken` (Set) to keep the name unique among rows already named.
 */
export function fictionalizeTeamRow(row, taken) {
  if (!row || row.real_name !== undefined) return row;
  const base = row.display_name || row.team_name;
  const name = uniqueTeamName(base, row.team_color, row.team_away_color, taken instanceof Set ? taken : null);
  return {
    ...row,
    real_name: base,
    team_name: name,
    display_name: name,
    short_name: fakeShortName(name, row.short_name),
    symbolic_name: "",
    team_logo_url: "",
  };
}

/**
 * Fictionalise a list of team rows with unique names (strongest clubs keep
 * the plain "<place> <colour>" name when two would clash). Order preserved.
 */
export function fictionalizeTeamRows(rows, taken = new Set()) {
  const order = (rows || [])
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (Number(b.r?.avg_overall) || 0) - (Number(a.r?.avg_overall) || 0) || String(a.r?.team_id).localeCompare(String(b.r?.team_id)));
  const out = new Array((rows || []).length);
  for (const { r, i } of order) {
    if (r?.real_name !== undefined) {
      if (r.display_name) taken.add(r.display_name);
      out[i] = r;
    } else out[i] = fictionalizeTeamRow(r, taken);
  }
  return out;
}

/** Apply unlicensed naming to a raw DB player row. */
export function fictionalizePlayerRow(row, teamNameById) {
  if (!row) return row;
  const tn = teamNameById?.[String(row.team_id)];
  const nat = row.nationality || row.nationality_name || "";
  const short = row.short_name || row.long_name;
  const long = row.long_name || row.short_name;
  // The long name follows the short one ("J. Holmes" → "Jack Holmes") so both agree
  const sp = fakePlayerParts(short, nat);
  return {
    ...row,
    // = fakePlayerName(short, nat), reusing the parts already worked out
    short_name: !short ? short : sp.single ? sp.last : sp.initialOnly ? `${sp.given[0]}. ${sp.last}` : `${sp.given} ${sp.last}`,
    long_name: sp.single ? fakePlayerName(long, nat) : `${sp.given} ${sp.last}`,
    team_name: tn || fakeTeamName(row.team_name),
    player_face_url: "",
  };
}

/** Database rows under the career's fictional names when real names are off (clubs by their world name). */
export function renameRows(state, rows) {
  if (state?.realNames !== false) return rows || [];
  const world = state.world?.teams || {};
  const club = new Map();
  return (rows || []).map((r) => {
    const id = r.team_id == null ? "" : String(r.team_id);
    let tn = club.get(id);
    if (tn === undefined) {
      const w = Object.values(world).find((c) => String(c.dbId ?? "") === id);
      tn = w?.name || fakeTeamName(r.team_name);
      club.set(id, tn);
    }
    return fictionalizePlayerRow(r, { [id]: tn });
  });
}
