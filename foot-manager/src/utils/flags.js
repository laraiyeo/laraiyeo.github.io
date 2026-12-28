/**
 * Emoji flag for a nationality as the database spells it ("Korea Republic",
 * "Côte d'Ivoire", "Congo DR", …). Built from the ISO 3166 code: two regional
 * indicator letters, or a tag sequence for England / Scotland / Wales.
 * Returns "" for a nationality it doesn't know.
 */
const ISO = {
  Afghanistan: "af", Albania: "al", Algeria: "dz", Andorra: "ad", Angola: "ao", "Antigua and Barbuda": "ag", Argentina: "ar", Armenia: "am",
  Australia: "au", Austria: "at", Azerbaijan: "az", Bangladesh: "bd", Barbados: "bb", Belarus: "by", Belgium: "be", Benin: "bj", Bermuda: "bm",
  Bolivia: "bo", "Bosnia and Herzegovina": "ba", Brazil: "br", Bulgaria: "bg", "Burkina Faso": "bf", Burundi: "bi", "Cabo Verde": "cv",
  "Cape Verde": "cv", Cameroon: "cm", Canada: "ca", "Central African Republic": "cf", Chad: "td", Chile: "cl", "China PR": "cn", China: "cn",
  "Chinese Taipei": "tw", Colombia: "co", Comoros: "km", Congo: "cg", "Congo DR": "cd", "DR Congo": "cd", "Costa Rica": "cr", "Côte d'Ivoire": "ci",
  "Ivory Coast": "ci", Croatia: "hr", Cuba: "cu", Curacao: "cw", "Curaçao": "cw", Cyprus: "cy", Czechia: "cz", "Czech Republic": "cz", Denmark: "dk",
  "Dominican Republic": "do", Ecuador: "ec", Egypt: "eg", "El Salvador": "sv", England: "gb-eng", "Equatorial Guinea": "gq", Estonia: "ee", "Faroe Islands": "fo",
  Finland: "fi", France: "fr", Gabon: "ga", Gambia: "gm", Georgia: "ge", Germany: "de", Ghana: "gh", Gibraltar: "gi", Greece: "gr", Grenada: "gd",
  Guatemala: "gt", Guinea: "gn", "Guinea-Bissau": "gw", Guyana: "gy", Haiti: "ht", Honduras: "hn", "Hong Kong": "hk", Hungary: "hu", Iceland: "is",
  India: "in", Indonesia: "id", Iran: "ir", Iraq: "iq", Ireland: "ie", "Republic of Ireland": "ie", Israel: "il", Italy: "it", Jamaica: "jm",
  Japan: "jp", Jordan: "jo", Kazakhstan: "kz", Kenya: "ke", "Korea Republic": "kr", "South Korea": "kr", Kosovo: "xk", Latvia: "lv", Lebanon: "lb",
  Liberia: "lr", Libya: "ly", Liechtenstein: "li", Lithuania: "lt", Luxembourg: "lu", Madagascar: "mg", Malawi: "mw", Malaysia: "my", Mali: "ml",
  Malta: "mt", Mauritania: "mr", Mexico: "mx", Moldova: "md", Montenegro: "me", Montserrat: "ms", Morocco: "ma", Mozambique: "mz", Namibia: "na",
  Netherlands: "nl", "New Caledonia": "nc", "New Zealand": "nz", Niger: "ne", Nigeria: "ng", "North Macedonia": "mk", "Northern Ireland": "gb",
  Norway: "no", Pakistan: "pk", Palestine: "ps", Panama: "pa", Paraguay: "py", Peru: "pe", Philippines: "ph", Poland: "pl", Portugal: "pt",
  "Puerto Rico": "pr", Qatar: "qa", Romania: "ro", Russia: "ru", Rwanda: "rw", "Saint Kitts and Nevis": "kn", "Saint Lucia": "lc",
  "Saudi Arabia": "sa", Scotland: "gb-sct", Senegal: "sn", Serbia: "rs", "Sierra Leone": "sl", Slovakia: "sk", Slovenia: "si", Somalia: "so",
  "South Africa": "za", Spain: "es", "Sri Lanka": "lk", Sudan: "sd", Suriname: "sr", Sweden: "se", Switzerland: "ch", Syria: "sy",
  Tajikistan: "tj", Tanzania: "tz", Thailand: "th", Togo: "tg", "Trinidad and Tobago": "tt", Tunisia: "tn", Turkey: "tr", "Türkiye": "tr",
  Uganda: "ug", Ukraine: "ua", "United Arab Emirates": "ae", UAE: "ae", "United States": "us", USA: "us", Uruguay: "uy", Uzbekistan: "uz", Vanuatu: "vu",
  Venezuela: "ve", Wales: "gb-wls", Yemen: "ye", Zambia: "zm", Zimbabwe: "zw",
  // International tournaments (data/tournamentData.js)
  Bahrain: "bh", Fiji: "fj", Kuwait: "kw", Kyrgyzstan: "kg", Nicaragua: "ni", Oman: "om", "Papua New Guinea": "pg",
  "Solomon Islands": "sb", Tahiti: "pf", Vietnam: "vn",
};

export const nationalityIso = (nat) => ISO[nat] || null;

export function flagEmoji(nat) {
  const iso = ISO[nat];
  if (!iso) return "";
  if (iso.startsWith("gb-")) {
    // 🏴 + the subdivision ("gbeng") as tag letters + cancel tag
    return String.fromCodePoint(0x1f3f4, ...[...iso.replace("-", "")].map((c) => 0xe0000 + c.charCodeAt(0)), 0xe007f);
  }
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
