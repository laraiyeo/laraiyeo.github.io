/**
 * venues.js — where a match is played: a club's own ground, or a neutral one.
 *
 * Neutral: the final of every UEFA competition and the UEFA Super Cup, the
 * domestic cup finals (and the semi-finals where the real ones are: Wembley,
 * Hampden), the super cups, play-off finals (cupRules.js, leagueRules.js,
 * superCupFlow.js mark those fixtures `neutral`) and summer tournaments. The
 * grounds are in data/venues.js. A UEFA final is never at the ground of a
 * finalist's own town: the next ground on the list takes it.
 *
 * On neutral ground nobody has a home crowd: no home advantage, both sets of
 * fans, no gate for the club's own ground, and the weather of that city.
 *
 * Everything is worked out from the fixture (nothing is stored), so it is the
 * same every time and older saves have it too.
 */
import { UEFA_FINALS, UEFA_POOL, CUP_VENUES, LEAGUE_CUP_VENUES, SUPER_CUP_VENUES } from "../data/venues";
import { CITY_COUNTRY } from "../data/tournamentData";
import { TIER_BY_KEY } from "../data/worldLeagues";
import { stationFor } from "./climate";
import { BASE_YEAR } from "./schedule";
import { fakeClubParts, hashStr } from "./fictional";

const S = (v) => (v == null ? "" : String(v));
const isEuroFinal = (m) => !!m?.isEuro && m.round === "Final";

/** Played on neutral ground? */
export const isNeutral = (m) => !!(m && !m.isFriendly && (m.neutral || m.venue || m.isTournament || isEuroFinal(m)));
/** The manager's club plays this at its own ground. */
export const atOwnGround = (state, m) => !!m && S(m.homeTeam) === S(state?.playerTeam) && !isNeutral(m);

const teamOf = (state, id) => {
  const k = S(id);
  return (state?.teams || []).find((t) => S(t.id) === k) || (state?.euroTeams || []).find((t) => S(t.id) === k) || state?.world?.teams?.[k] || null;
};

// Club → its league's key, once per world.leagues
let leagueIndex = { of: null, map: null };
function leagueOf(world, id) {
  if (!world?.leagues) return null;
  if (leagueIndex.of !== world.leagues) {
    const map = new Map();
    for (const k of Object.keys(world.leagues)) for (const t of world.leagues[k]?.teams || []) map.set(S(t), k);
    leagueIndex = { of: world.leagues, map };
  }
  return leagueIndex.map.get(S(id)) || null;
}

/** The country a club plays in (a Welsh club in the English leagues: England). */
export function countryOfClub(state, team) {
  const world = state?.world;
  const id = S(team?.id);
  const key = leagueOf(world, id);
  const own = id && id === S(state?.playerTeam) ? world?.meta?.[world?.userLeague]?.country || state?.leagueData?.country : null;
  return (key && world.meta?.[key]?.country) || own || team?.country || world?.teams?.[id]?.nationality || world?.meta?.[world?.userLeague]?.country || state?.leagueData?.country || "";
}

/** The name that says where a club is from (one the manager renamed: what it was called before). */
const originName = (t) => t?.formerNames?.[0]?.name || t?.name || "";
/** The climate at a club's own ground. */
export const stationOfClub = (state, team) => stationFor(countryOfClub(state, team), originName(team));
/** The climate at the manager's own ground. */
export const stationAtHome = (state) => stationOfClub(state, teamOf(state, state?.playerTeam));

const townOf = (t) => (t ? S(fakeClubParts(originName(t)).place).toLowerCase() : "");
const HOME_TOWN = { catalonia: "barcelona" };
/** Is this city the club's own? ("Barcelona" for Barcelona, "Munich" for Bayern) */
function sameTown(city, t) {
  const town = townOf(t);
  const c = city.toLowerCase();
  return !!town && ((HOME_TOWN[town] || town).includes(c) || (town.length > 3 && c.includes(town)));
}

const baseYear = (state, m) => BASE_YEAR + (Number(m?.season || state?.currentSeason || 1) - 1);

/** The first ground from `start` on that isn't in a finalist's town. */
function pickGround(list, start, clubs, strict) {
  for (let i = 0; i < list.length; i++) {
    const v = list[(start + i) % list.length];
    if (!strict || !clubs.some((t) => sameTown(v.city, t))) return v;
  }
  return list[start % list.length];
}

/** Which competition a neutral fixture belongs to → its ground. */
function groundFor(state, m) {
  const clubs = [teamOf(state, m.homeTeam), teamOf(state, m.awayTeam)].filter(Boolean);
  const uefa = m.isEuro ? m.euroKey : m.isSuperCup && m.superKey === "UEFA" ? "UEFA" : null;
  if (uefa) {
    // The super cup opens the season; the finals are the spring after
    const year = baseYear(state, m) + (uefa === "UEFA" ? 0 : 1);
    const pool = UEFA_POOL[uefa] || UEFA_POOL.UCL;
    const named = UEFA_FINALS[uefa]?.[year];
    const list = named ? [named, ...pool.filter((v) => v !== named)] : pool;
    return pickGround(list, named ? 0 : hashStr(`${uefa}|final`) % pool.length + (year % pool.length), clubs, true);
  }
  const country = m.isSuperCup ? m.superKey : state?.world?.meta?.[state?.world?.userLeague]?.country || TIER_BY_KEY[state?.world?.userLeague]?.country || state?.leagueData?.country || "";
  const y = baseYear(state, m);
  if (m.isSuperCup && SUPER_CUP_VENUES[country]) {
    const { venues, by } = SUPER_CUP_VENUES[country];
    // (one played in mid-season falls in the new year)
    const year = (m.week || 1) > 10 ? y + 1 : y;
    return by?.[year] || pickGround(venues, year % venues.length, clubs, venues.length > 1);
  }
  const list = (/^lcup/.test(S(m.id)) && LEAGUE_CUP_VENUES[country]) || CUP_VENUES[country];
  if (!list) return null;
  // Argentina's cup is neutral from the first round: every tie somewhere else
  const start = list.length > 1 ? hashStr(/^Final/.test(S(m.round)) ? `${country}|${y}` : S(m.id)) % list.length : 0;
  return pickGround(list, start, clubs, list.length > 1);
}

/**
 * The neutral ground of a fixture: { name, city, country, capacity|null, roof,
 * label: "Wembley Stadium, London" }, or null when it's at the home club's.
 * Without the licence the grounds have plain names ("London National Stadium").
 */
export function neutralVenue(state, m) {
  if (!isNeutral(m)) return null;
  if (m.venue) return { name: m.venue, city: m.venue, country: CITY_COUNTRY[m.venue] || m.venue, capacity: null, roof: false, label: m.venue, tournament: true };
  const v = groundFor(state, m);
  if (!v) return { name: "Neutral ground", city: "", country: countryOfClub(state, teamOf(state, m.homeTeam)), capacity: 40000, roof: false, label: "Neutral ground" };
  const real = state?.realNames !== false && state?.world?.realNames !== false;
  const name = real ? v.name : `${v.city} ${v.capacity >= 60000 ? "National Stadium" : "Arena"}`;
  return { name, city: v.city, country: v.country, capacity: v.capacity, roof: !!v.roof, label: real ? `${name}, ${v.city}` : name };
}

/** The climate a fixture is played in. */
export function stationOfMatch(state, m, homeTeam) {
  const v = neutralVenue(state, m);
  return v ? stationFor(v.country, v.city) : stationOfClub(state, homeTeam || teamOf(state, m?.homeTeam));
}

/** " at Wembley Stadium, London" for the mails ("" at a club's own ground). */
export const venueText = (state, m) => {
  const v = neutralVenue(state, m);
  return v ? (v.city ? ` at ${v.label}` : " on neutral ground") : "";
};

/**
 * The crowd at a neutral ground: both clubs bring their own. A final of two big
 * clubs is full; two small ones leave seats empty at a national stadium.
 */
export function neutralCrowd(state, m, capacity) {
  // A summer tournament sells out nearly everywhere
  if (m.isTournament || m.venue) return Math.round((capacity || 40000) * (0.86 + (hashStr(`${m.id}|crowd`) % 100) / 850));
  const reps = [teamOf(state, m.homeTeam), teamOf(state, m.awayTeam)].map((t) => t?.reputation ?? 60);
  const final = /^Final/.test(S(m.round)) || isEuroFinal(m) || m.isSuperCup;
  const fill = 0.45 + ((reps[0] + reps[1]) / 2 - 55) / 60 + (final ? 0.3 : 0.1) + ((hashStr(`${m.id}|crowd`) % 100) / 100 - 0.5) * 0.06;
  return Math.round((capacity || 40000) * Math.max(0.25, Math.min(0.985, fill)));
}
