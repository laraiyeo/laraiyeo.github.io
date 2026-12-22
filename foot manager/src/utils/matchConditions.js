/**
 * matchConditions.js — the weather and the light a match is played in.
 *
 * Every fixture gets conditions that never change under the manager's feet
 * (seeded from the fixture, like its kick-off time):
 *   • weather  clear | cloudy | rain | heavyRain | snow | fog | wind. It is
 *     built on fans.weatherFor (what the attendance model already uses), so
 *     a wet day that kept the crowd down is the wet day on the pitch. It is
 *     then refined by the month and the home club's climate: snow needs a
 *     cold winter, fog comes in the autumn and winter, a hot country is
 *     mostly clear.
 *   • temperature (°C) from the month, the climate, the time of day and the
 *     weather.
 *   • phase  day | afternoon | evening | night: the kick-off time against the
 *     month's sunset. The light also changes during the game (lightAt): a
 *     5:30 PM kick-off in October starts at dusk and ends under floodlights.
 *   • roofClosed: a retractable roof at the manager's ground shuts out rain,
 *     snow and fog (the pitch plays like a dry, still day).
 *
 * effects (consumed by engine/liveMatchEngine.js):
 *   goals, shots, fouls, offside, corners, injury, drain   rate multipliers
 *   errors     chance a keeper spills a shot he'd normally save (× 0.5)
 *   turnover   extra share of open-play minutes lost to a slip / bad touch
 *   longShots  how often attempts come from distance
 *   physical   weight of strength over technique in a player's rating
 *              (+: the strong, direct side copes better on a heavy pitch)
 *   leveller   how much the conditions squeeze the gap between the sides
 *   homeEdge   extra home advantage (a night game under the lights)
 *   move       off-ball running pace in the live view
 */
import { weatherFor } from "./fans";
import { scheduleOf, matchDateOf } from "./schedule";

export const WEATHER_KEYS = ["clear", "cloudy", "rain", "heavyRain", "snow", "fog", "wind"];

export const WEATHERS = {
  clear: { key: "clear", name: "Clear", icon: "sunny", nightIcon: "moon" },
  cloudy: { key: "cloudy", name: "Overcast", icon: "partly-sunny", nightIcon: "cloudy-night" },
  rain: { key: "rain", name: "Rain", icon: "rainy" },
  heavyRain: { key: "heavyRain", name: "Heavy rain", icon: "thunderstorm" },
  snow: { key: "snow", name: "Snow", icon: "snow" },
  fog: { key: "fog", name: "Fog", icon: "cloud" },
  wind: { key: "wind", name: "Windy", icon: "flag" },
};

export const PHASES = {
  day: { key: "day", name: "Day", icon: "sunny" },
  afternoon: { key: "afternoon", name: "Afternoon", icon: "partly-sunny" },
  evening: { key: "evening", name: "Evening", icon: "cloudy-night" },
  night: { key: "night", name: "Night", icon: "moon" },
};

const NEUTRAL = { goals: 1, shots: 1, fouls: 1, offside: 1, corners: 1, injury: 1, drain: 1, errors: 0, turnover: 0, longShots: 1, physical: 0, leveller: 0, homeEdge: 0, move: 1 };

/** What each kind of weather does to a game (before heat / cold / light). */
export const WEATHER_EFFECTS = {
  clear: {},
  cloudy: {},
  // A wet, quick surface: the ball skids, keepers spill, shots from distance are worth a go
  rain: { goals: 1.04, shots: 1.08, fouls: 1.1, injury: 1.08, drain: 1.04, errors: 0.06, turnover: 0.04, longShots: 1.3, physical: 0.025, leveller: 0.05, move: 0.96 },
  // Standing water: passes hold up, legs go, the bigger, direct side copes better
  heavyRain: { goals: 0.92, shots: 1.0, fouls: 1.2, injury: 1.15, drain: 1.1, errors: 0.1, turnover: 0.08, longShots: 1.35, physical: 0.05, leveller: 0.1, move: 0.9 },
  // Footing and touch both go: fewer chances, more mistakes, the great leveller
  snow: { goals: 0.8, shots: 0.85, fouls: 1.1, injury: 1.25, drain: 1.12, errors: 0.1, turnover: 0.1, longShots: 0.9, physical: 0.06, leveller: 0.16, move: 0.85 },
  // Nobody sees much: shots from range are a lottery, linesmen miss runs
  fog: { goals: 0.9, shots: 0.86, offside: 1.35, errors: 0.05, turnover: 0.03, longShots: 0.55, leveller: 0.08 },
  // Long balls and crosses go astray, more set pieces
  wind: { goals: 0.96, shots: 0.95, corners: 1.15, errors: 0.04, turnover: 0.05, longShots: 0.75, physical: 0.015, leveller: 0.05 },
};

// ── Climate ──────────────────────────────────────────────────────────────────
const COLD = /russia|ukraine|norway|sweden|finland|denmark|poland|czech|slovakia|austria|switzerland|scotland|iceland|belarus|kazakhstan|canada|estonia|latvia|lithuania|hungary|romania|serbia|croatia|slovenia|bosnia|bulgaria|germany|georgia|armenia|azerbaijan|moldova|faroe/i;
const WARM = /spain|portugal|italy|greece|turkey|t[üu]rkiye|cyprus|israel|malta|morocco|tunisia|algeria|united states|usa|japan|korea|china|chile|uruguay|argentina|south africa|australia|new zealand/i;
const HOT = /brazil|saudi|emirates|uae|qatar|egypt|mexico|nigeria|ghana|india|thailand|indonesia|colombia|ecuador|peru|venezuela|senegal|cameroon|ivory|c[ôo]te|bahrain|kuwait|oman|jordan|iraq|iran|paraguay|bolivia|costa rica|jamaica|panama/i;
const SOUTH = /argentina|brazil|chile|uruguay|paraguay|australia|new zealand|south africa|peru|bolivia/i;

/** "cold" | "temperate" | "warm" | "hot" for a country name. */
export function climateOf(country = "") {
  const c = String(country || "");
  if (!c) return "temperate";
  if (HOT.test(c)) return "hot";
  if (WARM.test(c)) return "warm";
  if (COLD.test(c)) return "cold";
  return "temperate";
}
export const southern = (country = "") => SOUTH.test(String(country || ""));

// Afternoon temperature by month (°C), temperate north (England-like)
const TEMP = [7, 8, 11, 14, 17, 20, 22, 22, 19, 15, 10, 7];
const CLIMATE_SHIFT = {
  cold: [-7, -6, -4, -2, -1, 0, 0, 0, -1, -3, -5, -7],
  temperate: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  warm: [6, 6, 6, 6, 6, 7, 8, 8, 7, 6, 6, 6],
  hot: [16, 16, 15, 14, 13, 13, 13, 13, 13, 14, 15, 16],
};
// Sunset (minutes after midnight, local clock) by month for a temperate north
const SUNSET = [980, 1035, 1110, 1200, 1250, 1280, 1270, 1220, 1155, 1080, 980, 955];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function hash01(s) {
  let h = 2166136261;
  const t = String(s);
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Sunset for a month (0-11) in a climate (warmer = nearer the equator = less swing). */
export function sunsetFor(month, climate = "temperate", south = false) {
  const mi = (((south ? month + 6 : month) % 12) + 12) % 12;
  const s = SUNSET[mi];
  const squeeze = climate === "hot" ? 0.3 : climate === "warm" ? 0.65 : climate === "cold" ? 1.15 : 1;
  return Math.round(1170 + (s - 1170) * squeeze);
}

/** Clock time (minutes after midnight) at a match minute: the half-time break counts. */
export const clockAt = (kickoff, minute = 0) => (kickoff || 900) + clamp(minute || 0, 0, 130) + ((minute || 0) > 45 ? 15 : 0);

/** How dark it is (0 broad daylight … 1 full night) at a clock time. */
export const darknessAt = (sunset, clock) => smooth(sunset - 30, sunset + 45, clock);

/** Light at a match minute: { dark 0..1, lights (floodlights on), dusk 0..1 (the orange of sunset) }. */
export function lightAt(cond, minute = 0) {
  if (!cond) return { dark: 1, lights: true, dusk: 0 };
  const clock = clockAt(cond.kickoff, minute);
  const dark = darknessAt(cond.sunset, clock);
  // Sunset glow peaks around sunset itself
  const dusk = clamp(1 - Math.abs(clock - cond.sunset) / 60, 0, 1) * (cond.weather === "clear" || cond.weather === "wind" ? 1 : 0.45);
  const gloomy = ["rain", "heavyRain", "snow", "fog"].includes(cond.weather) && !cond.roofClosed;
  return { dark, lights: dark > 0.2 || (gloomy && dark > 0.02) || cond.roofClosed, dusk };
}

/**
 * Conditions for a fixture.
 * @param match   the fixture ({ id, week, day, kickoff, season… })
 * @param opts    { season, country (home club's), roof: "retractable"|… (the manager's ground when at home), month }
 */
export function conditionsFor(match, opts = {}) {
  const m = match || {};
  const sch = (() => {
    try {
      return scheduleOf(m);
    } catch (e) {
      return { day: 0, kickoff: 900 };
    }
  })();
  const kickoff = Number.isFinite(m.kickoff) ? m.kickoff : Number.isFinite(sch.kickoff) ? sch.kickoff : 900;
  let month = Number.isFinite(opts.month) ? opts.month : null;
  if (month == null) {
    try {
      month = m.week ? matchDateOf(m, opts.season || m.season || 1).getMonth() : 5; // a summer tournament / no calendar: June
    } catch (e) {
      month = 9;
    }
  }
  const country = opts.country || "";
  const climate = climateOf(country);
  const south = southern(country);
  const lm = south ? (month + 6) % 12 : month; // the month as the local season feels it
  const winter = lm === 11 || lm <= 1;
  const autumnWinter = lm >= 9 || lm <= 2;

  // Base roll: the attendance model's weather for this fixture, then refined
  const base = weatherFor(m, m.week || 1);
  const r = hash01(`cond|${m.id}|${m.week || 0}|${m.season || opts.season || 0}`);
  let weather;
  if (base === "sunny") weather = "clear";
  else if (base === "cloudy") weather = climate !== "hot" && autumnWinter && r < 0.3 ? "fog" : "cloudy";
  else if (base === "rain") {
    if ((climate === "hot" || climate === "warm") && lm >= 5 && lm <= 7) weather = r < 0.5 ? "clear" : "cloudy";
    else weather = r < 0.3 ? "heavyRain" : "rain";
  } else if (base === "wind") weather = "wind";
  else if (base === "cold") {
    const snowy = climate === "cold" ? autumnWinter && r < 0.75 : climate === "temperate" ? winter && r < 0.4 : false;
    weather = snowy ? "snow" : climate === "hot" ? "clear" : r < 0.5 ? "clear" : "cloudy";
  } else weather = "cloudy";
  // A hot country is mostly dry
  if (climate === "hot" && (weather === "fog" || weather === "snow")) weather = "clear";
  // Snow only in a cold month
  if (weather === "snow" && !(winter || (climate === "cold" && autumnWinter))) weather = "rain";
  // A fixture can carry its weather (a scripted occasion, tests)
  if (WEATHERS[m.weather]) weather = m.weather;

  const sunset = sunsetFor(month, climate, south);
  const d0 = darknessAt(sunset, clockAt(kickoff, 0));
  const phase = d0 >= 0.7 ? "night" : d0 > 0.12 ? "evening" : kickoff < 840 ? "day" : "afternoon";

  // Temperature
  let temp = TEMP[lm] + CLIMATE_SHIFT[climate][lm];
  temp += phase === "night" ? -4 : phase === "evening" ? -2 : phase === "day" ? -1 : 0;
  if (weather === "clear" && (phase === "day" || phase === "afternoon")) temp += 2;
  if (weather === "rain" || weather === "heavyRain") temp -= 2;
  if (weather === "wind") temp -= 1;
  temp += Math.round((hash01(`t|${m.id}`) - 0.5) * 4);
  if (weather === "snow") temp = Math.min(temp, 1);
  if (base === "cold" && weather !== "snow") temp = Math.min(temp, 4);
  temp = Math.round(temp);

  const roofClosed = opts.roof === "retractable" && ["rain", "heavyRain", "snow", "fog"].includes(weather);
  const cond = { weather, phase, temp, kickoff, sunset, month, climate, roofClosed, base };
  cond.effects = effectsOf(cond);
  return cond;
}

/** Gameplay effects of a set of conditions (see the header). */
export function effectsOf(cond) {
  const e = { ...NEUTRAL };
  if (!cond) return e;
  const w = cond.roofClosed ? {} : WEATHER_EFFECTS[cond.weather] || {};
  Object.assign(e, w);
  const t = cond.temp;
  // Heat in the sun: legs go faster, the tempo drops
  if (Number.isFinite(t) && t >= 26 && (cond.phase === "day" || cond.phase === "afternoon") && !cond.roofClosed) {
    const k = clamp((t - 24) * 0.02, 0, 0.3);
    e.drain *= 1 + k;
    e.goals *= 1 - k * 0.25;
    e.move *= 1 - k * 0.25;
  } else if (Number.isFinite(t) && t >= 24) {
    e.drain *= 1.04;
  }
  // Freezing: tight hamstrings
  if (Number.isFinite(t) && t <= 1 && !cond.roofClosed) e.injury *= 1.12;
  // A night game under the lights: the home crowd is louder
  if (cond.phase === "night" || cond.phase === "evening") e.homeEdge += 0.25;
  return e;
}

/** Name + icon of the weather (the moon / night cloud after dark). */
export function weatherBadge(cond, minute = 0) {
  if (!cond) return { name: "", icon: "sunny" };
  const w = WEATHERS[cond.weather] || WEATHERS.clear;
  const dark = lightAt(cond, minute).dark > 0.5;
  return { name: cond.roofClosed ? `${w.name} · roof closed` : w.name, icon: dark && w.nightIcon ? w.nightIcon : w.icon };
}

/** "Rain · 8°C · Evening" */
export function conditionsLabel(cond) {
  if (!cond) return "";
  const w = WEATHERS[cond.weather] || WEATHERS.clear;
  return `${w.name} · ${cond.temp}°C · ${(PHASES[cond.phase] || PHASES.afternoon).name}${cond.roofClosed ? " · roof closed" : ""}`;
}

/** What the conditions mean for the game, for the pre-match screen (assistant's notes). */
export function conditionNotes(cond) {
  if (!cond) return [];
  const out = [];
  const e = cond.effects || effectsOf(cond);
  if (cond.roofClosed) out.push("The roof is closed: a dry, still pitch whatever it's doing outside.");
  else if (cond.weather === "rain") out.push("A wet, quick surface: the ball skids, keepers can spill it, and shots from distance are worth a go.");
  else if (cond.weather === "heavyRain") out.push("Standing water: passes will hold up and legs will go. A strong, direct side copes better than a passing one.");
  else if (cond.weather === "snow") out.push("Snow on the pitch: touch and footing both go. Expect fewer chances, more mistakes, and a closer game than the form says.");
  else if (cond.weather === "fog") out.push("Fog: shots from range are a lottery and the linesmen will miss a few runs.");
  else if (cond.weather === "wind") out.push("A strong wind: long balls and crosses will go astray. More set pieces.");
  if (e.drain >= 1.1) out.push(`It's ${cond.temp}°C: legs will go quicker than usual. Fresh subs will matter.`);
  if (cond.temp <= 1 && !cond.roofClosed) out.push(`It's ${cond.temp}°C: cold muscles pull more easily.`);
  if (cond.phase === "night" || cond.phase === "evening") out.push("Under the lights: the home crowd is louder.");
  return out;
}

// ── Colours (sky, light, surface) ────────────────────────────────────────────
const hex = (h) => {
  const s = String(h || "#000000").replace("#", "");
  return [parseInt(s.slice(0, 2), 16) || 0, parseInt(s.slice(2, 4), 16) || 0, parseInt(s.slice(4, 6), 16) || 0];
};
const toHex = (c) => `#${c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`;
export const mixHex = (a, b, t) => {
  const A = hex(a);
  const B = hex(b);
  const k = clamp(t, 0, 1);
  return toHex(A.map((v, i) => v + (B[i] - v) * k));
};

const SKY_DAY = ["#3F7FCC", "#A6D2F2"];
const SKY_DUSK = ["#26306A", "#E58A55"];
const SKY_NIGHT = ["#0A0A0A", "#142742"];
const SKY_WEATHER = {
  cloudy: ["#6F7A86", "#B4BCC5"],
  rain: ["#4A535D", "#7D8690"],
  heavyRain: ["#363E47", "#5E6670"],
  snow: ["#8E98A3", "#D7DCE2"],
  fog: ["#9CA4AB", "#C9CED3"],
  wind: ["#5C86B8", "#B9D2E6"],
};

/** [top, bottom] of the sky at a match minute. */
export function skyColors(cond, minute = 0) {
  if (!cond) return SKY_NIGHT;
  const { dark, dusk } = lightAt(cond, minute);
  const wx = cond.roofClosed ? null : SKY_WEATHER[cond.weather];
  let top = wx ? wx[0] : SKY_DAY[0];
  let bot = wx ? wx[1] : SKY_DAY[1];
  if (dusk > 0) {
    top = mixHex(top, SKY_DUSK[0], dusk * 0.8);
    bot = mixHex(bot, SKY_DUSK[1], dusk * 0.85);
  }
  // Night: a little of the weather's grey stays (clouds lit by the town)
  const nTop = wx ? mixHex(SKY_NIGHT[0], wx[0], 0.12) : SKY_NIGHT[0];
  const nBot = wx ? mixHex(SKY_NIGHT[1], wx[1], 0.15) : SKY_NIGHT[1];
  return [mixHex(top, nTop, dark), mixHex(bot, nBot, dark)];
}

/**
 * The light over the whole scene at a minute: { color, opacity } of a tint
 * (cool at night, warm at dusk, grey in the murk) — null in plain daylight.
 */
export function ambientTint(cond, minute = 0) {
  if (!cond) return null;
  const { dark, dusk } = lightAt(cond, minute);
  const murky = !cond.roofClosed && ["rain", "heavyRain", "snow", "fog", "cloudy"].includes(cond.weather);
  if (dark > 0.05) return { color: "#0A1838", opacity: Math.round(dark * 0.2 * 100) / 100 };
  if (dusk > 0.05) return { color: "#FF8A3D", opacity: Math.round(dusk * 0.1 * 100) / 100 };
  if (murky) return { color: cond.weather === "snow" ? "#DDE6F0" : "#5A6470", opacity: cond.weather === "heavyRain" ? 0.14 : 0.08 };
  if (cond.phase === "afternoon" && cond.weather === "clear") return { color: "#FFD27A", opacity: 0.05 };
  return null;
}

/** An overlay for the grass: snow lying, a sheen of water — or null. */
export function surfaceTint(cond) {
  if (!cond || cond.roofClosed) return null;
  if (cond.weather === "snow") return { fill: "#F4F7FA", opacity: 0.42 };
  if (cond.weather === "heavyRain") return { fill: "#0E2A33", opacity: 0.22 };
  if (cond.weather === "rain") return { fill: "#123540", opacity: 0.12 };
  if (cond.weather === "fog") return { fill: "#C9CED3", opacity: 0.1 };
  return null;
}

/** Floodlight glow strength (0..1) for the lamps' halos. */
export const glowStrength = (cond, minute = 0) => {
  if (!cond) return 0.55;
  const l = lightAt(cond, minute);
  return l.lights ? Math.round((0.2 + l.dark * 0.35) * 100) / 100 : 0.06;
};

/** The precipitation / fog the view should draw: { kind: "rain"|"snow"|"fog"|null, heavy, wind }. */
export function particlesOf(cond) {
  if (!cond || cond.roofClosed) return { kind: null };
  if (cond.weather === "rain") return { kind: "rain", heavy: false, wind: 0.15 };
  if (cond.weather === "heavyRain") return { kind: "rain", heavy: true, wind: 0.3 };
  if (cond.weather === "snow") return { kind: "snow", heavy: false, wind: 0.2 };
  if (cond.weather === "fog") return { kind: "fog" };
  if (cond.weather === "wind") return { kind: "wind" };
  return { kind: null };
}

/** Conditions for the manager's current fixture from game state (home club's country, the user's roof). */
export function matchConditions(state, match, homeTeam) {
  if (!match) return null;
  const userHome = homeTeam && state && String(homeTeam.id) === String(state.playerTeam);
  const world = state?.world || {};
  const league = world.meta?.[world.userLeague] || {};
  const id = homeTeam ? String(homeTeam.id) : "";
  // A visiting club abroad (a European tie): its own country, else its league's
  const wc = id ? world.teams?.[id] : null;
  const leagueKey = id && world.leagues ? Object.keys(world.leagues).find((k) => (world.leagues[k]?.teams || []).map(String).includes(id)) : null;
  const country = homeTeam?.country || wc?.nationality || (leagueKey && world.meta?.[leagueKey]?.country) || league.country || state?.leagueData?.country || "";
  try {
    return conditionsFor(match, { season: state?.currentSeason || 1, country, roof: userHome ? state?.stadium?.roof : null, month: match.month });
  } catch (e) {
    return null;
  }
}
