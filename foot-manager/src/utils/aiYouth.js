/**
 * aiYouth.js — every computer-run club brings through its own youngsters.
 *
 * Each summer (ADVANCE_SEASON) every club except the manager's promotes a
 * youth intake into its senior squad. How many, and how good, follows the
 * division the club plays in, by its place in its country's pyramid:
 *
 *   • top flight (level 1):        6 a club (7 at the biggest), aged 17–18,
 *                                   wonderkids to top prospects (potential 78–93);
 *   • middle divisions:            3 a club, aged 17–18, good prospects to
 *                                   squad players (potential 62–75);
 *   • the lowest modelled division: 1 a club, aged 17, a squad player
 *                                   (potential 62–67).
 * (The bands are academyInsights.prospectTier's: wonderkid 84+, top prospect
 * 78+, good prospect 70+, squad player 62+.)
 *
 * The career's own league (state.teams): the youngsters join the squads for
 * real (leagueYouthIntake) and develop like everyone else (aging.js, their
 * minutes). A club that goes over AI_SQUAD_CAP lets its weakest surplus go
 * (never below a line's minimum): the decent ones join the free-agent pool,
 * the rest leave the game's football.
 *
 * The rest of the world (other leagues' clubs, read from the database) gets
 * the same intakes without anything being saved: each youngster is drawn
 * from a seed (club, season, number) and aged deterministically to the
 * career's year (worldYouthMarket), so the same player is there every time
 * the market loads. They are listed on the transfer market at their club for
 * WORLD_YOUTH_SEASONS seasons (17–21); a club promoted into the league brings
 * its youngsters with it (worldYouthOf) — the same players, same ids.
 *
 * Ids: `yth_<club>_<season>_<n>`, the same whether the club was in the
 * career's league or the world's that summer.
 */
import { prospectBody, kidNation } from "./academy";
import { agePlayerOneYear, lastAgedYear, newYearOf } from "./aging";
import { playerValue, playerWage } from "./customSquad";
import { seeded } from "./sim";
import { hashStr } from "./fictional";
import { MIN_PER_POSITION } from "./aiTransfers";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const str = (v) => (v == null ? "" : String(v));

/** Per division band: how many a club takes in, their ages and their ceiling. */
export const YOUTH_INTAKE = {
  top: { n: 6, ages: [17, 18], pot: [78, 93], label: "wonderkids to top prospects" },
  mid: { n: 3, ages: [17, 18], pot: [62, 75], label: "good prospects to squad players" },
  last: { n: 1, ages: [17, 17], pot: [62, 67], label: "squad players" },
};
/** A computer-run club's senior squad stops growing here (worldMarket MAX_SQUAD). */
export const AI_SQUAD_CAP = 32;
/** World youngsters stay on the market at their club for this many seasons (17 → 21). */
export const WORLD_YOUTH_SEASONS = 4;
/** Released players at least this good go to the free-agent pool; weaker ones leave the game. */
export const RELEASE_POOL_MIN_OVR = 58;
const FREE_AGENT_CAP = 80; // retirement.js FREE_AGENT_CAP (not imported: retirement → aging → … cycle)
const RETIRED_IDS_CAP = 600; // retirement.js RETIRED_IDS_CAP

/**
 * The band of a division: "top" (its country's level 1), "last" (its lowest
 * modelled level, below the top) or "mid". Falls back to the league's level.
 */
export function tierBand(world, key, fallbackLevel = 1) {
  const meta = world?.meta?.[key];
  const level = meta?.level || fallbackLevel || 1;
  if (level <= 1) return "top";
  if (meta?.lowest != null) return meta.lowest ? "last" : "mid";
  const country = meta?.country;
  if (!country) return "mid";
  const levels = Object.values(world?.meta || {})
    .filter((m) => m && country && m.country === country)
    .map((m) => m.level || 1);
  const lowest = levels.length ? Math.max(...levels) : level;
  return level >= lowest ? "last" : "mid";
}

/** How many youngsters a club of this band (and strength) takes in. */
export function intakeCount(band, rating = 65, rng = Math.random) {
  const b = YOUTH_INTAKE[band] || YOUTH_INTAKE.mid;
  return b.n + (band === "top" && rating >= 80 && rng() < 0.5 ? 1 : 0);
}

const GROUPS6 = ["GK", "DEF", "DEF", "MID", "MID", "FWD"];
const ROTATE = ["DEF", "MID", "FWD", "MID", "DEF", "GK", "FWD", "MID", "DEF"];

/** Position groups for an intake of `n` (a balanced six for the top flight). */
function intakeGroups(n, r) {
  if (n >= 6) return [...GROUPS6, ...Array.from({ length: n - 6 }, () => ["MID", "FWD", "DEF"][Math.floor(r() * 3)])];
  const start = Math.floor(r() * ROTATE.length);
  return Array.from({ length: n }, (_, i) => ROTATE[(start + i * 2) % ROTATE.length]);
}

/**
 * One club's intake for `season`: an array of senior players, drawn from a
 * seed so the same club and season always give the same youngsters.
 * @param club { id, name, color, logo, rating, nationality }
 */
export function youthIntakeFor(club, season, band) {
  const cid = str(club?.id);
  const b = YOUTH_INTAKE[band] || YOUTH_INTAKE.mid;
  const r = seeded(hashStr(`youth|${cid}|${season}`));
  const rating = Number(club?.rating) || 65;
  const n = intakeCount(band, rating, r);
  const groups = intakeGroups(n, r);
  return groups.map((pos, i) => {
    const pr = seeded(hashStr(`youth|${cid}|${season}|${i}`));
    const age = b.ages[0] + Math.floor(pr() * (b.ages[1] - b.ages[0] + 1));
    // Better clubs find a little better within their band
    const lift = clamp((rating - (band === "top" ? 76 : band === "mid" ? 68 : 62)) * 0.35, -3, 4);
    // Skewed low: most are the band's lower end, the very best are rare
    const potential = Math.round(clamp(b.pot[0] + Math.pow(pr(), 2) * (b.pot[1] - b.pot[0]) + lift, b.pot[0], b.pot[1]));
    // How far from the ceiling at 17: a top flight kid is already ~60
    const gap = (band === "top" ? 22 : band === "mid" ? 19 : 16) + pr() * 6 - (age - 17) * 2;
    const overall = Math.round(clamp(potential - gap, 45, 72));
    const nationality = kidNation(club?.nationality || "", pr);
    const body = prospectBody(pos, overall, nationality, pr);
    const value = playerValue({ overall, age, position: pos, potential, skillMoves: body.skillMoves, weakFoot: body.weakFoot });
    const history = { teamId: cid, teamName: club?.name || "", teamColor: club?.color || "", teamLogoUrl: club?.logo || "", startSeason: season, startWeek: 1 };
    return {
      id: `yth_${cid}_${season}_${i}`,
      ...body,
      age,
      overall,
      exactOverall: overall,
      potential,
      value,
      wage: playerWage({ overall, age }),
      contract: 3,
      morale: 75,
      fitness: 100,
      fatigue: 0,
      suspended: 0,
      suspensionAge: 0,
      injured: 0,
      yellowCardAccumulation: 0,
      playerFaceUrl: "",
      jerseyNumber: 40 + i,
      teamId: cid,
      teamName: club?.name || "",
      teamColor: club?.color || "",
      teamLogoUrl: club?.logo || "",
      teamHistory: [history],
      youthIntake: { season, clubId: cid, band },
    };
  });
}

// ── The career's league ─────────────────────────────────────────────────────

const lineCount = (players, pos) => players.filter((p) => (p.position || "MID") === pos && !p.loanedOut).length;

/**
 * A squad over AI_SQUAD_CAP lets its weakest surplus go: lowest overall first
 * (older players a little sooner, this summer's youngsters and loanees never),
 * keeping every line at its minimum. Returns { players, released }.
 */
export function trimSquad(players, cap = AI_SQUAD_CAP, keepIds = new Set()) {
  let list = [...(players || [])];
  const released = [];
  if (list.length <= cap) return { players: list, released };
  const score = (p) => (p.overall || 50) - Math.max(0, (p.age || 25) - 29) * 1.5 + ((p.potential || 0) - (p.overall || 0) > 6 && (p.age || 25) <= 21 ? 4 : 0);
  const candidates = list
    .filter((p) => !keepIds.has(str(p.id)) && !p.isLoan && !p.loanedOut && !p.onLoanFrom)
    .sort((a, b) => score(a) - score(b));
  for (const p of candidates) {
    if (list.length <= cap) break;
    const pos = p.position || "MID";
    if (lineCount(list, pos) <= (MIN_PER_POSITION[pos] || 0)) continue;
    list = list.filter((x) => x !== p);
    released.push(p);
  }
  return { players: list, released };
}

/** A club in the career's league as a youth-intake club ({ id, name, … rating, nationality }). */
function leagueClub(t, nationality) {
  const top = [...(t.players || [])].map((p) => p.overall || 60).sort((a, b) => b - a).slice(0, 14);
  return {
    id: t.id,
    name: t.name || t.displayName || "",
    color: t.teamColor || "",
    logo: t.teamLogoUrl || "",
    rating: top.length ? top.reduce((s, v) => s + v, 0) / top.length : 65,
    nationality,
  };
}

/**
 * The summer intake for every computer-run club in the career's league
 * (`teams`, next season's line-up), the division band from `leagueKey`.
 * Returns { teams, freeAgents, retiredIds, added, released, mail }.
 */
export function leagueYouthIntake(state, teams, { season, leagueKey, level } = {}) {
  const world = state?.world;
  const key = leagueKey || world?.userLeague;
  const band = tierBand(world, key, level || state?.leagueData?.level || 1);
  const nationality = world?.meta?.[key]?.country || state?.leagueData?.country || "";
  const mine = str(state?.playerTeam);
  const releasedAll = [];
  const added = [];
  const out = (teams || []).map((t) => {
    if (!t || t.guest || str(t.id) === mine) return t;
    const have = new Set((t.players || []).map((p) => str(p.id)));
    const fresh = youthIntakeFor(leagueClub(t, nationality), season, band).filter((p) => !have.has(p.id));
    if (!fresh.length) return t;
    // This summer's youngsters (and those a promoted club just brought) stay
    const keep = new Set([...fresh.map((p) => p.id), ...(t.players || []).filter((p) => (p.youthIntake?.season || 0) >= season - 1).map((p) => str(p.id))]);
    const { players, released } = trimSquad([...(t.players || []), ...fresh], Math.max(AI_SQUAD_CAP, 0), keep);
    added.push(...fresh.map((p) => ({ p, team: t })));
    released.forEach((p) => releasedAll.push({ p, from: t }));
    const gone = new Set(released.map((p) => str(p.id)));
    const next = { ...t, players };
    if (gone.size) {
      ["captain", "viceCaptain", "penaltyTaker", "freeKickTaker", "cornerTaker"].forEach((k) => {
        if (t[k] != null && gone.has(str(t[k]))) next[k] = null;
      });
      if (t.savedLineup) next.savedLineup = null;
    }
    return next;
  });
  // The decent ones look for a club (the free-agent pool); the rest leave the game
  const pool = releasedAll
    .filter(({ p }) => (p.overall || 0) >= RELEASE_POOL_MIN_OVR)
    .map(({ p, from }) => ({
      ...p,
      teamId: null,
      contract: 1,
      released: { season: season - 1, from: from.name || from.displayName || null, fromId: from.id, squadCut: true },
      teamHistory: (p.teamHistory || []).map((h, i, a) => (i === a.length - 1 && !h.endSeason ? { ...h, endSeason: season - 1, endWeek: state.currentWeek || 1 } : h)),
    }));
  const existing = Array.isArray(state?.freeAgents) ? state.freeAgents : [];
  const freeAgents = [...existing, ...pool].slice(0, FREE_AGENT_CAP);
  // Database players who left: the market stops listing them at the old club
  // (the same list contracts.js uses for released players)
  const dbGone = releasedAll.map(({ p }) => str(p.id)).filter((id) => /^\d+$/.test(id));
  const retiredIds = [...dbGone, ...(Array.isArray(state?.retiredIds) ? state.retiredIds : [])].slice(0, RETIRED_IDS_CAP);
  const best = [...added].sort((a, b) => (b.p.potential || 0) - (a.p.potential || 0)).slice(0, 5);
  const mail = added.length
    ? {
        id: `mail_ai_youth_${season}`,
        subject: `Youth intakes: ${added.length} new faces around the league`,
        body:
          `The league's clubs have promoted ${added.length} youngster${added.length > 1 ? "s" : ""} from their academies this summer (${YOUTH_INTAKE[band].label}).` +
          `\n\nThey're on the transfer market like everyone else.${world?.leagues ? " Clubs in the other leagues and abroad brought youngsters through too." : ""}`,
        type: "transfer",
        read: false,
        week: 1,
        season,
        timestamp: Date.now(),
        // Laid out like the manager's own academy intake mail (MailDetail AiYouthIntake):
        // the prospects to watch, then every club's intake
        data: {
          kind: "aiYouth",
          season,
          band,
          count: added.length,
          released: releasedAll.length,
          freed: pool.length,
          players: best.map(({ p, team }) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, potential: p.potential, teamId: team.id, teamName: team.name || team.displayName, teamColor: team.teamColor || "", teamLogo: team.teamLogoUrl || "" })),
          clubs: intakeByClub(added),
        },
      }
    : null;
  return { teams: out, freeAgents, retiredIds, added: added.length, released: releasedAll.length, mail };
}

/** Every club's intake for the mail: [{ teamId, teamName, teamColor, teamLogo, players: [{ id, name, position, age, overall }] }]. */
function intakeByClub(added) {
  const by = new Map();
  for (const { p, team } of added) {
    const k = str(team.id);
    if (!by.has(k)) by.set(k, { teamId: team.id, teamName: team.name || team.displayName, teamColor: team.teamColor || "", teamLogo: team.teamLogoUrl || "", players: [] });
    by.get(k).players.push({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall });
  }
  return [...by.values()].sort((a, b) => String(a.teamName).localeCompare(String(b.teamName)));
}

// ── The rest of the world ───────────────────────────────────────────────────

/** The division key a world club played in during `season`, or null (the career's league, or unknown). */
export function worldLeagueOf(state, clubId, season) {
  const world = state?.world;
  if (!world) return null;
  const cid = str(clubId);
  if (season === (world.season ?? state.currentSeason)) {
    for (const [key, lg] of Object.entries(world.leagues || {})) {
      if (key === world.userLeague) continue;
      if ((lg.teams || []).some((x) => str(x) === cid)) return key;
    }
    return null;
  }
  const arch = state.worldTables?.[season];
  if (arch) {
    const row = arch[cid];
    if (!Array.isArray(row) || !arch._lg?.[row[0]]) return null;
    return row[0];
  }
  // Older than the archive: where it is now (if that isn't the career's league)
  return worldLeagueOf(state, clubId, world.season ?? state.currentSeason);
}

/** How many New Years the world has aged through since the summer of `season`. */
const agingsSince = (state, season) => Math.max(0, lastAgedYear(state) - newYearOf(season) + 1);

/** A world youngster aged to now (seeded, so the same every time). */
function agedYouth(p, years, season) {
  let out = p;
  for (let k = 0; k < years; k++) {
    const r = seeded(hashStr(`youthAge|${p.id}|${k}`));
    // They play youth and reserve football: a modest share of first-team minutes
    out = agePlayerOneYear(out, { year: newYearOf(season + k), rng: r, playShare: 0.4 });
  }
  if (years) {
    const { yearDelta, ...rest } = out;
    out = { ...rest, value: playerValue({ overall: rest.overall, age: rest.age, position: rest.position, potential: rest.potential }), wage: playerWage({ overall: rest.overall, age: rest.age }) };
  }
  return out;
}

const worldClub = (world, id, realNames, dbName) => {
  const w = world?.teams?.[id] || {};
  return {
    id,
    name: (realNames && dbName ? dbName(id) : null) || w.name || "",
    color: w.color || "",
    logo: realNames ? w.logo || "" : "",
    rating: w.rating || 65,
    nationality: w.nationality || "",
  };
};

// Intakes are fixed once drawn (seeded): kept between market loads, so a New
// Year only re-ages them. Bounded: cleared when it grows past BASE_CACHE_MAX.
const baseCache = new Map();
const BASE_CACHE_MAX = 6000;

/**
 * One world club's youngsters still there in `season` (intakes from the last
 * WORLD_YOUTH_SEASONS summers when the club was outside the career's league),
 * aged to now. `taken` = ids already in the career (signed, released, …).
 */
export function worldYouthOf(state, clubId, { season = state?.currentSeason || 1, taken = new Set(), realNames = false, dbName = null } = {}) {
  const world = state?.world;
  if (!world) return [];
  const cid = str(clubId);
  const out = [];
  for (let s = Math.max(2, season - WORLD_YOUTH_SEASONS + 1); s <= season; s++) {
    const key = worldLeagueOf(state, cid, s);
    if (!key) continue;
    const club = worldClub(world, cid, realNames, dbName);
    const band = tierBand(world, key);
    const bk = `${cid}|${s}|${band}|${club.name}|${club.logo}`;
    if (!baseCache.has(bk)) baseCache.set(bk, youthIntakeFor(club, s, band));
    for (const p of baseCache.get(bk)) {
      if (taken.has(p.id)) continue;
      out.push(agedYouth(p, agingsSince(state, s), s));
    }
  }
  return out;
}

/** A club joining the career's league with its world youngsters (worldYouthOf) in its squad. */
export function withClubYouth(team, youth) {
  if (!team || !youth?.length) return team;
  const have = new Set((team.players || []).map((p) => str(p.id)));
  const name = team.name || team.displayName || "";
  const fresh = youth
    .filter((p) => !have.has(str(p.id)))
    .map((p) => ({
      ...p,
      teamId: team.id,
      teamName: name,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      teamHistory: (p.teamHistory || []).map((h) => ({ ...h, teamId: team.id, teamName: name, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "" })),
    }));
  return fresh.length ? { ...team, players: [...(team.players || []), ...fresh] } : team;
}

let cache = { key: "", list: [] };

/**
 * Every world club's youngsters, for the transfer market (in `teamId`/`teamName`
 * market form). Cached per season / year / archive, `taken` filtered each call.
 */
export function worldYouthMarket(state, { taken = new Set(), realNames = false, dbName = null } = {}) {
  const world = state?.world;
  if (!world?.leagues) return [];
  const season = state.currentSeason || 1;
  if (season < 2) return [];
  const key = `${season}|${lastAgedYear(state)}|${world.userLeague}|${Object.keys(state.worldTables || {}).join(",")}|${realNames ? 1 : 0}|${Object.keys(world.teams || {}).length}`;
  if (cache.key !== key) {
    if (baseCache.size > BASE_CACHE_MAX) baseCache.clear();
    const list = [];
    for (const [lk, lg] of Object.entries(world.leagues)) {
      if (lk === world.userLeague) continue;
      for (const id of lg.teams || []) list.push(...worldYouthOf(state, id, { season, realNames, dbName }));
    }
    cache = { key, list };
  }
  return taken.size ? cache.list.filter((p) => !taken.has(p.id)) : cache.list;
}

/** Ids already in the career: squads, the pool, the gone, the deals (the market leaves them out). */
export function careerTakenIds(state) {
  const ids = new Set();
  for (const t of state?.teams || []) for (const p of t.players || []) ids.add(str(p.id));
  for (const p of state?.freeAgents || []) ids.add(str(p?.id));
  for (const id of state?.retiredIds || []) ids.add(str(id));
  for (const x of state?.transferHistory || []) if (x?.playerId != null) ids.add(str(x.playerId));
  for (const x of state?.loansAbroad || []) if (x?.player?.id != null || x?.playerId != null) ids.add(str(x.player?.id ?? x.playerId));
  return ids;
}
