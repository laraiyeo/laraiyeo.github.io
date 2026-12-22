/**
 * changeClub.js — resigning from the current club (Settings → Resign & change
 * club) and taking over another one straight away.
 *
 *  • clubDirectory: every club the manager could take over, by country and
 *    league — the career league's clubs (full squads) and, in a world career,
 *    every other league and country (taking one of those moves the career
 *    there mid-season: foreignJob.switchLeague, the same as a job offer from
 *    abroad after a sacking).
 *  • randomClubs: three clubs picked at random among those that meet the
 *    manager's specifications (country, league, division, squad strength).
 *    A seed gives the same three for the same filters; "Shuffle" changes it.
 *  • The move itself is the usual TAKE_JOB with `resign: true` (gameState.js):
 *    the old club's spell ends as "Resigned" on the manager's career, a mail
 *    confirms it, and the new club starts as after any other appointment.
 */
import { leagueTable, squadRating } from "./world";

const str = (v) => (v == null ? "" : String(v));
const hashStr = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rngFrom = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const ANY = "any";
/** Division filter for the random pick. */
export const LEVEL_FILTERS = [
  { key: ANY, label: "Any division" },
  { key: "top", label: "Top flight" },
  { key: "lower", label: "Lower divisions" },
];
/** Squad strength filter for the random pick (thirds of the clubs that meet the other filters). */
export const STRENGTH_FILTERS = [
  { key: ANY, label: "Any squad" },
  { key: "strong", label: "Strong" },
  { key: "mid", label: "Average" },
  { key: "weak", label: "Weak" },
];
export const RANDOM_COUNT = 3;

/** Can the manager resign now? (not while dismissed: the Job Centre handles that) */
export function canResign(state) {
  if (!state?.playerTeam) return { ok: false, why: "No club to resign from." };
  if (state.sacked) return { ok: false, why: "You've been dismissed: choose your next club in the Job Centre." };
  return { ok: true };
}

/**
 * Every club the manager could take over, as
 * { countries: [{ country, flag, leagues: [{ key, name, level, country, flag, own, clubs: [...] }] }] }.
 * The manager's country comes first, then the rest alphabetically; leagues by division.
 * A club: { teamId, name, color, logo, strength, position, of, played, league, leagueKey, country, flag, level, foreign }.
 */
export function clubDirectory(state) {
  const me = str(state?.playerTeam);
  const world = state?.world;
  const leagues = [];
  const ownRows = () => {
    // The career league: the table as it stands, squads from the career's teams
    const table = [...(state?.league || [])].filter(Boolean).sort(
      (a, b) => (b.points || 0) - (a.points || 0) || (b.goalsFor || 0) - (b.goalsAgainst || 0) - ((a.goalsFor || 0) - (a.goalsAgainst || 0)) || (b.goalsFor || 0) - (a.goalsFor || 0),
    );
    return table.map((e, i) => ({ id: str(e.teamId), pos: i + 1, played: e.played || 0 }));
  };
  const teamOf = (id) => (state?.teams || []).find((t) => str(t.id) === id && !t.guest);
  const ld = state?.leagueData || {};

  if (world?.leagues && world.meta) {
    for (const [key, lg] of Object.entries(world.leagues)) {
      const meta = world.meta[key];
      if (!meta || !(lg?.teams || []).length) continue;
      const own = key === world.userLeague;
      const rows = own ? ownRows() : leagueTable(state, key).map((r, i) => ({ id: str(r.id), pos: i + 1, played: r.p || 0 }));
      const clubs = [];
      rows.forEach((r) => {
        if (r.id === me) return;
        if (own) {
          const t = teamOf(r.id);
          if (!t || !(t.players || []).length) return;
          clubs.push({ teamId: t.id, name: t.name, color: t.teamColor || "", logo: t.teamLogoUrl || "", strength: Math.round(squadRating(t)), position: r.pos, of: rows.length, played: r.played, foreign: false });
        } else {
          const c = world.teams?.[r.id];
          if (!c) return;
          clubs.push({ teamId: r.id, name: c.name, color: c.color || "", logo: c.logo || "", strength: Math.round(c.rating || 60), position: r.pos, of: rows.length, played: r.played, foreign: true });
        }
      });
      const name = own ? ld.leagueName || meta.name : meta.name;
      const country = meta.country || ld.country || "World";
      const flag = meta.flag || "";
      clubs.forEach((c) => Object.assign(c, { league: name, leagueKey: key, country, flag, level: meta.level || 1 }));
      if (clubs.length) leagues.push({ key, name, level: meta.level || 1, country, flag, own, clubs });
    }
  } else {
    // A career without the world: its own league only
    const key = str(ld.leagueId || "league");
    const rows = ownRows();
    const clubs = rows
      .filter((r) => r.id !== me)
      .map((r) => {
        const t = teamOf(r.id);
        return t && (t.players || []).length
          ? { teamId: t.id, name: t.name, color: t.teamColor || "", logo: t.teamLogoUrl || "", strength: Math.round(squadRating(t)), position: r.pos, of: rows.length, played: r.played, foreign: false, league: ld.leagueName || "League", leagueKey: key, country: ld.country || "Your country", flag: "", level: ld.level || 1 }
          : null;
      })
      .filter(Boolean);
    if (clubs.length) leagues.push({ key, name: ld.leagueName || "League", level: ld.level || 1, country: ld.country || "Your country", flag: "", own: true, clubs });
  }

  const homeCountry = (leagues.find((l) => l.own) || {}).country;
  const byCountry = new Map();
  leagues.forEach((l) => {
    if (!byCountry.has(l.country)) byCountry.set(l.country, { country: l.country, flag: l.flag, leagues: [] });
    byCountry.get(l.country).leagues.push(l);
  });
  const countries = [...byCountry.values()];
  countries.forEach((c) => c.leagues.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)));
  countries.sort((a, b) => (a.country === homeCountry ? -1 : b.country === homeCountry ? 1 : a.country.localeCompare(b.country)));
  return { countries, homeCountry, ownLeague: (leagues.find((l) => l.own) || {}).key || null };
}

/** Every club of the directory that meets the filters ({ country, league, level, strength }; "any" or missing = no limit). */
export function filterClubs(dir, filters = {}) {
  const { country = ANY, league = ANY, level = ANY, strength = ANY } = filters || {};
  let pool = [];
  (dir?.countries || []).forEach((c) => {
    if (country !== ANY && c.country !== country) return;
    c.leagues.forEach((l) => {
      if (league !== ANY && l.key !== league) return;
      if (level === "top" && l.level !== 1) return;
      if (level === "lower" && l.level === 1) return;
      pool.push(...l.clubs);
    });
  });
  if (strength !== ANY && pool.length) {
    const sorted = [...pool].sort((a, b) => b.strength - a.strength || str(a.teamId).localeCompare(str(b.teamId)));
    const third = Math.max(1, Math.round(sorted.length / 3));
    pool = strength === "strong" ? sorted.slice(0, third) : strength === "weak" ? sorted.slice(-third) : sorted.slice(third, Math.max(third + 1, sorted.length - third));
  }
  return pool;
}

/** A short line on the club's situation, for the random picks. */
export function clubNote(c) {
  if (!c) return "";
  if (c.played >= 3 && c.position === 1) return "Top of the table";
  if (c.played >= 3 && c.of && c.position <= 3) return "Chasing the title";
  if (c.played >= 3 && c.of && c.position > c.of - 3) return "In a relegation fight";
  if (c.played >= 3 && c.of && c.position <= Math.ceil(c.of / 2)) return "In the top half";
  if (c.played >= 3) return "In the bottom half";
  return "Season just under way";
}

/**
 * RANDOM_COUNT clubs picked at random among those that meet the filters
 * (spread over different leagues when the league is open), strongest first.
 * Same state, filters and seed: same clubs.
 */
export function randomClubs(state, filters = {}, seed = 0, count = RANDOM_COUNT, dir = null) {
  const pool = filterClubs(dir || clubDirectory(state), filters);
  if (!pool.length) return [];
  const f = filters || {};
  const rng = rngFrom(hashStr(`resign|${state?.currentSeason}|${state?.currentWeek}|${state?.playerTeam}|${seed}|${f.country || ANY}|${f.league || ANY}|${f.level || ANY}|${f.strength || ANY}`));
  const order = pool.map((c) => ({ c, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.c);
  const picks = [];
  const leagues = new Set();
  // First pass: one club per league; then fill from the rest
  for (const c of order) {
    if (picks.length >= count) break;
    if (leagues.has(c.leagueKey)) continue;
    picks.push(c);
    leagues.add(c.leagueKey);
  }
  for (const c of order) {
    if (picks.length >= count) break;
    if (!picks.includes(c)) picks.push(c);
  }
  return picks.sort((a, b) => b.strength - a.strength).map((c) => ({ ...c, note: clubNote(c) }));
}

/** The resignation mail (gameState TAKE_JOB with resign: true). */
export function resignationMail(state, oldName, newName) {
  return {
    id: `mail_resign_${state.currentSeason}_${state.currentWeek}_${Date.now()}`,
    subject: `You have resigned from ${oldName || "your club"}`,
    body: `You handed in your resignation at ${oldName || "your club"} in week ${state.currentWeek} of season ${state.currentSeason} and have taken over at ${newName}. ${oldName || "Your old club"} carry on without you: your record there stays on your manager career.`,
    type: "board",
    read: false,
    week: state.currentWeek,
    season: state.currentSeason,
    timestamp: Date.now(),
  };
}
