/**
 * climate.js — what the weather does in a place on a date.
 *
 * The averages are in data/climates.js. This file finds the climate of a town
 * (from a club's name, real or look-alike), and rolls a day's weather from it:
 * the temperature first, then whether it rains (snows when it's cold enough),
 * then fog, wind or sunshine. The same key always gives the same day.
 */
import { STATIONS, PLACES, COUNTRY_ALIAS } from "../data/climates";
import { NATION_POINTS } from "../data/tournamentData";
import { fakeClubParts } from "./fictional";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const plain = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[øØ]/g, "o").replace(/[ıİ]/g, "i").replace(/[əƏ]/g, "e").replace(/[łŁ]/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function hash01(s) {
  let h = 2166136261;
  const t = String(s);
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  // (a last mix: keys that differ in one digit must not give neighbouring days)
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** A country the table doesn't have: a climate from where it is on the map. */
const made = {};
function madeUp(country) {
  if (made[country]) return made[country];
  const p = NATION_POINTS[country];
  if (!p) return (made[country] = STATIONS.london);
  const [lon, lat] = p;
  const a = Math.abs(lat);
  const hi = a < 12 ? 31 : a < 24 ? 33 : 33 - (a - 24) * 0.33;
  const lo = a < 12 ? 30 : a < 24 ? 26 : 26 - (a - 24) * 0.85;
  const mid = (hi + lo) / 2 + 1;
  const wet = a < 12 ? [8, 14, 12, 14] : a < 24 ? [3, 4, 12, 7] : a < 38 ? [6, 5, 3, 5] : [10, 9, 9, 9];
  const south = lat < 0;
  return (made[country] = {
    key: plain(country), lat, lon, utc: Math.round(lon / 15), dst: false,
    high: south ? [hi, mid, lo, mid] : [lo, mid, hi, mid],
    wet: south ? [wet[2], wet[3], wet[0], wet[1]] : wet,
    drop: 6, fog: a > 38 ? 1.2 : 0.3, wind: 1,
  });
}

const found = new Map();
/**
 * The climate of a club or a town in a country.
 * @param country  "Spain", "Türkiye"… (club names repeat between countries)
 * @param name     the club's name (real or look-alike) or a city; "" = the country's usual climate
 */
export function stationFor(country, name = "") {
  const c = COUNTRY_ALIAS[country] || country || "";
  const key = `${c}|${name}`;
  const hit = found.get(key);
  if (hit) return hit;
  const P = PLACES[c];
  let st = null;
  if (P) {
    // The town a real club is from ("Real Betis" → "seville"), then the name itself
    const words = name ? [` ${plain(fakeClubParts(name).place)} `, ` ${plain(name)} `] : [];
    for (const w of words) {
      const at = P.at.find(([, towns]) => towns.some((t) => w.includes(` ${t} `)));
      if (at) {
        st = STATIONS[at[0]];
        break;
      }
    }
    st = st || STATIONS[P.def];
  }
  st = st || madeUp(c);
  if (found.size > 3000) found.clear();
  found.set(key, st);
  return st;
}

/** A value given for January, April, July and October, on a day of the year (0-365). */
export function seasonal(four, doy) {
  const x = ((((doy - 15) / 91.3) % 4) + 4) % 4;
  const i = Math.floor(x);
  const t = x - i;
  const k = (1 - Math.cos(Math.PI * t)) / 2;
  return four[i % 4] + (four[(i + 1) % 4] - four[i % 4]) * k;
}

export const dayOfYear = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86400000);

const yearMean = (st) => (st.high[0] + st.high[1] + st.high[2] + st.high[3]) / 4;

/** "cold" | "temperate" | "warm" | "hot" */
export function climateKind(st) {
  const m = yearMean(st);
  return m >= 27 ? "hot" : m >= 18.3 ? "warm" : m <= 13.4 ? "cold" : "temperate";
}

/** Sunset at a station on a day (minutes after midnight, local clock). */
export function sunsetAt(st, doy) {
  const rad = Math.PI / 180;
  const decl = 23.44 * Math.sin(((284 + doy) / 365) * 2 * Math.PI) * rad;
  const lat = st.lat * rad;
  const cosH = clamp((Math.sin(-0.833 * rad) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl)), -1, 1);
  const half = (Math.acos(cosH) / rad) * 4;
  const summer = st.lat >= 0 ? doy >= 88 && doy < 300 : doy >= 277 || doy < 95;
  const noon = 720 + st.utc * 60 - st.lon * 4 + (st.dst && summer ? 60 : 0);
  return Math.round(noon + half);
}

/**
 * The day at a station: { weather, temp }.
 * @param key   what makes the day its own (the fixture)
 * @param late  0 a kick-off in the afternoon … 1 late in the evening: colder
 */
export function dayWeather(st, doy, key, late = 0) {
  const r = (tag) => hash01(`${tag}|${key}`);
  const high = seasonal(st.high, doy);
  const wet = Math.max(0, seasonal(st.wet, doy));
  // How far a day strays from the average: little by the sea and in the tropics, a lot inland
  const swing = Math.max(...st.high) - Math.min(...st.high);
  const sd = 1.2 + swing * 0.11;
  const bell = r("t1") + r("t2") + r("t3") - 1.5; // about normal, sd 0.5
  let temp = high + bell * 2 * sd - st.drop * late;
  // A rainy day isn't rain at kick-off every time
  const pWet = clamp((wet / 30) * 0.68, 0, 0.75);
  const cold = high <= 9.6;
  let weather;
  if (r("wet") < pWet) {
    temp -= high > 22 ? 3 : 1;
    if (temp <= 2.4 && cold) {
      weather = "snow";
      temp = Math.min(temp, 1);
    } else {
      // Storms where it's hot, steady rain where it isn't
      weather = r("heavy") < (high > 27 ? 0.55 : high > 20 ? 0.38 : 0.24) ? "heavyRain" : "rain";
    }
  } else {
    // Fog: still, cool days in the colder half of the year (more of it after dark)
    const coolHalf = high < yearMean(st) + 1 && high < 21;
    const spring = (doy + (st.lat < 0 ? 182 : 0)) % 365;
    const pFog = coolHalf ? st.fog * 0.036 * (1 + late * 0.35) * (spring > 60 && spring < 180 ? 0.3 : 1) : 0;
    const pWind = st.wind * 0.06 * (high < yearMean(st) ? 1.25 : 0.8);
    const x = r("sky");
    if (x < pFog) weather = "fog";
    else if (x < pFog + pWind) weather = "wind";
    else {
      const winterGrey = Math.abs(st.lat) > 44 ? clamp((yearMean(st) - high) / 40, 0, 0.3) : 0;
      const sunny = clamp(0.88 - (wet / 30) * 1.05 - winterGrey, 0.12, 0.95);
      weather = r("sun") < sunny ? "clear" : "cloudy";
      if (weather === "clear" && high > 8) temp += 1;
    }
  }
  return { weather, temp: Math.round(temp) };
}
