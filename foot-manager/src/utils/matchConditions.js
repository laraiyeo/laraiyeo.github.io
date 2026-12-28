/**
 * matchConditions.js — the weather and the light a match is played in.
 *
 * Every fixture gets conditions that never change under the manager's feet
 * (seeded from the fixture, like its kick-off time):
 *   • weather  clear | cloudy | rain | heavyRain | snow | fog | wind, from the
 *     climate of the town the match is played in on that date (climate.js,
 *     data/climates.js): Seville is dry and hot in August, Bergen is wet all
 *     year, Milan has its winter fog, Mumbai its monsoon. The crowd model
 *     (fans.js) uses the same weather, so a wet day that kept the crowd down
 *     is the wet day on the pitch.
 *   • temperature (°C) from that climate, the date and the hour.
 *   • phase  day | afternoon | evening | night: the kick-off time against the
 *     sunset there and then. The light also changes during the game (lightAt):
 *     a 5:30 PM kick-off in October starts at dusk and ends under floodlights.
 *   • neutral, place: a final on neutral ground has the weather of its city,
 *     and no home crowd (venues.js).
 *   • roofClosed: a retractable roof (the manager's ground, or a neutral one
 *     that has it) shuts out rain, snow and fog (the pitch plays like a dry,
 *     still day).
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
import { stationFor, climateKind, dayOfYear, dayWeather, sunsetAt } from "./climate";
import { neutralVenue, stationOfMatch } from "./venues";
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
/** "cold" | "temperate" | "warm" | "hot" for a country (its usual climate). */
export const climateOf = (country = "") => climateKind(stationFor(country));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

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
 * @param opts    { season, country + town (where it is played; town: a club's name or a city) or station (climate.js),
 *                  roof: "retractable"|… , month, neutral, place (the neutral ground's city) }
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
  // The date: a summer tournament's own, a given month, else the calendar's
  let date = null;
  try {
    if (m.date) date = new Date(`${String(m.date).slice(0, 10)}T12:00:00`);
    else if (Number.isFinite(opts.month)) date = new Date(2026, opts.month, 15, 12);
    else if (m.week) date = matchDateOf(m, opts.season || m.season || 1);
  } catch (e) {
    date = null;
  }
  if (!date || Number.isNaN(date.getTime())) date = new Date(2026, 5, 15, 12);
  const doy = dayOfYear(date);
  const month = date.getMonth();
  const station = opts.station || stationFor(opts.country || "", opts.town || "");
  const climate = climateKind(station);

  const sunset = sunsetAt(station, doy);
  const d0 = darknessAt(sunset, clockAt(kickoff, 0));
  const phase = d0 >= 0.7 ? "night" : d0 > 0.12 ? "evening" : kickoff < 840 ? "day" : "afternoon";
  const day = dayWeather(station, doy, `${m.id}|${m.week || 0}|${m.season || opts.season || 0}`, clamp((kickoff - 960) / 300, 0, 1));
  // A fixture can carry its weather (a scripted occasion, tests)
  const weather = WEATHERS[m.weather] ? m.weather : day.weather;
  const temp = weather === "snow" ? Math.min(day.temp, 1) : day.temp;

  const roofClosed = opts.roof === "retractable" && ["rain", "heavyRain", "snow", "fog"].includes(weather);
  const cond = { weather, phase, temp, kickoff, sunset, month, climate, roofClosed, ...(opts.neutral ? { neutral: true } : {}), ...(opts.place ? { place: opts.place } : {}) };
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
  // A night game under the lights: the home crowd is louder (on neutral ground there isn't one)
  if (!cond.neutral && (cond.phase === "night" || cond.phase === "evening")) e.homeEdge += 0.25;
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
  if (cond.neutral) out.push("Neutral ground: no home advantage, and half the crowd is theirs.");
  else if (cond.phase === "night" || cond.phase === "evening") out.push("Under the lights: the home crowd is louder.");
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

/** The conditions as the crowd model knows them (fans.WEATHER). */
export const crowdWeather = (cond) =>
  !cond ? "cloudy" : cond.weather === "snow" || (cond.temp <= 1 && !cond.roofClosed) ? "cold" : cond.weather === "rain" || cond.weather === "heavyRain" ? "rain" : cond.weather === "wind" ? "wind" : cond.weather === "clear" ? "sunny" : "cloudy";

/** Conditions of a fixture from game state: the home club's town or the neutral ground's city, and the roof there. */
export function matchConditions(state, match, homeTeam) {
  if (!match) return null;
  try {
    const venue = neutralVenue(state, match);
    const userHome = !venue && homeTeam && state && String(homeTeam.id) === String(state.playerTeam);
    return conditionsFor(match, {
      season: state?.currentSeason || 1,
      station: stationOfMatch(state, match, homeTeam),
      roof: venue ? (venue.roof ? "retractable" : null) : userHome ? state?.stadium?.roof : null,
      month: match.month,
      neutral: !!venue,
      place: venue?.city || null,
    });
  } catch (e) {
    return null;
  }
}
