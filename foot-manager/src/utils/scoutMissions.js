/**
 * scoutMissions.js — sending the head scout out to find players (Scout screen).
 *
 *   The manager picks where the scout goes (the club's own country, its
 *   continent or the whole world) and what to look for (position, age,
 *   potential, price). The trip costs money up front and takes some weeks;
 *   when the scout is back a mail arrives and the report is on the Scout
 *   screen until the next trip starts.
 *
 *   The scout's level (their Eye for a player and Contacts, from the staff
 *   member) decides how many names come back and how close the read on each
 *   one is. Those closer reads stay with the club: state.scoutKnowledge keeps
 *   { w, at } per player id (w = the width of the OVR band the scout managed,
 *   at = absolute week), and scouting.js#ratingRange uses it everywhere, so the
 *   Transfers screen shows the tighter band too (half the market's width for
 *   the same Eye, see scouting.js for the tables). The width is stored rather
 *   than the band itself so the read stays right as the player develops.
 *
 *   state.scouting = { mission: {...} | null, report: {...} | null, trips }
 *   Both fields are absent on older saves: everything here reads them safely.
 */
import { halfStars, formatMoney } from "./clubSystems";
import { hash01, moneyScale, absWeek } from "./clubScale";
import { pay } from "./clubReducer";
import { fakePlayerName, fakeTeamName } from "./fictional";
import { WORLD_COUNTRIES } from "../data/worldLeagues";
import { scoutEye, tripWidth } from "./scouting";
import { staffMember } from "./staffRelativity";

export const scoutActions = {
  START_SCOUT_MISSION: "START_SCOUT_MISSION",
  CANCEL_SCOUT_MISSION: "CANCEL_SCOUT_MISSION",
};
const SCOUT_ACTION_TYPES = new Set(Object.values(scoutActions));
export const isScoutAction = (type) => SCOUT_ACTION_TYPES.has(type);

/** Where the scout can go. Cost is at Premier League money (scaled down for poorer leagues). */
export const SCOPES = {
  country: { key: "country", label: "Country", icon: "flag", weeks: 2, cost: 80_000, base: 3, per: 1.2, desc: "Players from your own country" },
  continent: { key: "continent", label: "Continent", icon: "map", weeks: 4, cost: 200_000, base: 4, per: 1.6, desc: "Players from across your continent" },
  world: { key: "world", label: "World", icon: "globe", weeks: 6, cost: 450_000, base: 5, per: 2.2, desc: "Players from anywhere in the world" },
};
export const SCOPE_KEYS = ["country", "continent", "world"];

/** Filter choices the Scout screen offers (null = any). */
export const POSITIONS = ["ALL", "GK", "DEF", "MID", "FWD"];
export const MAX_AGES = [null, 19, 21, 23, 27];
export const MIN_POTENTIALS = [null, 70, 75, 80, 85];
/** Current ability floor: players ready to play now. */
export const MIN_OVERALLS = [null, 60, 65, 70, 75, 80];
/** Price ceilings as a share of the transfer budget (the amount is fixed when the trip starts). */
export const PRICE_CAPS = [null, 1, 0.5, 0.25];

export const MAX_FINDS = 20;
/** Most players the club keeps a closer read on (oldest reads go first). */
export const SCOUT_KNOWLEDGE_CAP = 300;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const myTeam = (s) => (s?.teams || []).find((t) => t.id === s.playerTeam);

// ─────────────────────────────────────────────────────────────────────────────
// The scout's level
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The head scout's working level: stars (½–5), Eye (how close the read is)
 * and Contacts (how many names), each ½–5. No scout → stars 0 (no trips).
 * Older staff without sub-skills use their star rating for both.
 */
export function scoutLevel(state) {
  const m = staffMember(state, "scout");
  if (!m || !m.rating) return { stars: 0, eye: 0, contacts: 0, name: null, network: 0 };
  const stars = halfStars(m.rating);
  // An unsettled scout works a star below themselves (as other staff do)
  const dip = (m.morale ?? 65) < 45 ? 1 : 0;
  const sub = (k) => clamp((Number.isFinite(m.sub?.[k]) ? m.sub[k] : stars) - dip, 0.5, 5);
  const network = Math.max(0, state?.facilities?.scoutingNetwork?.level ?? 1);
  return { stars, eye: scoutEye(state), contacts: sub("contacts"), name: m.name || "Your scout", network };
}

/**
 * Width of the OVR band a scout with this Eye brings back from a trip: half
 * the market's band for the same Eye, never under one point (1★ → 6,
 * 2★ → 5, 3★ → 3, 4★ → 2, 5★ → 1). Always a range.
 */
export const knowledgeWidth = (eye) => tripWidth(clamp(eye || 0.5, 0.5, 5));

/** How many names come back from a trip of this scope. */
export function intakeCount(scope, level) {
  const sc = SCOPES[scope] || SCOPES.country;
  const contacts = typeof level === "number" ? level : level?.contacts || 0;
  const network = typeof level === "number" ? 0 : Math.floor((level?.network || 0) / 2);
  return clamp(Math.round(sc.base + sc.per * contacts) + network, 2, MAX_FINDS);
}

/** Cost of a trip: dearer the further the scout goes; scaled to the league's money. */
export function missionCost(state, scope) {
  const sc = SCOPES[scope] || SCOPES.country;
  const k = clamp(Number(moneyScale(state)) || 1, 0.12, 1.3);
  return Math.max(1000, Math.round((sc.cost * k) / 1000) * 1000);
}
export const missionWeeks = (scope) => (SCOPES[scope] || SCOPES.country).weeks;

// ─────────────────────────────────────────────────────────────────────────────
// Countries and continents (by nationality, as the database has them)
// ─────────────────────────────────────────────────────────────────────────────

const CONTINENT_NATIONS = {
  europe: ["England", "Germany", "Spain", "France", "Italy", "Netherlands", "Norway", "Sweden", "Denmark", "Republic of Ireland", "Ireland", "Portugal", "Poland", "Belgium", "Romania", "Austria", "Türkiye", "Turkey", "Scotland", "Switzerland", "Croatia", "Wales", "Serbia", "Greece", "Czechia", "Ukraine", "Finland", "Northern Ireland", "Kosovo", "Bosnia and Herzegovina", "Albania", "Slovakia", "Iceland", "Hungary", "Slovenia", "Georgia", "Cyprus", "Montenegro", "Bulgaria", "Israel", "Russia", "North Macedonia", "Luxembourg", "Azerbaijan", "Lithuania", "Malta", "Armenia", "Moldova", "Latvia", "Estonia", "Faroe Islands", "Belarus", "Liechtenstein", "Gibraltar", "Andorra", "Kazakhstan", "San Marino"],
  southAmerica: ["Argentina", "Brazil", "Uruguay", "Colombia", "Chile", "Paraguay", "Ecuador", "Venezuela", "Peru", "Bolivia"],
  northAmerica: ["United States", "USA", "Canada", "Mexico", "Jamaica", "Suriname", "Curacao", "Panama", "Haiti", "Costa Rica", "Honduras", "Dominican Republic", "Trinidad and Tobago", "Grenada", "Guyana", "Saint Kitts and Nevis", "Guatemala", "El Salvador", "Antigua and Barbuda", "Saint Lucia", "Montserrat", "Cuba", "Bermuda", "Puerto Rico", "Barbados"],
  africa: ["Nigeria", "Côte d'Ivoire", "Senegal", "Morocco", "Ghana", "Cameroon", "Mali", "Algeria", "Congo DR", "Gambia", "Guinea", "Tunisia", "Angola", "Cabo Verde", "Burkina Faso", "Guinea-Bissau", "Togo", "Sierra Leone", "Zimbabwe", "South Africa", "Congo", "Comoros", "Kenya", "Equatorial Guinea", "Mauritania", "Gabon", "Egypt", "Benin", "Zambia", "Uganda", "Madagascar", "Liberia", "Mozambique", "Central African Republic", "Tanzania", "Libya", "Burundi", "Rwanda", "Malawi", "Somalia", "Niger", "Namibia", "Chad", "Sudan"],
  asia: ["Korea Republic", "South Korea", "China PR", "Saudi Arabia", "India", "Australia", "Japan", "New Zealand", "Syria", "Iraq", "Indonesia", "United Arab Emirates", "Hong Kong", "Iran", "Uzbekistan", "Philippines", "Palestine", "Jordan", "Chinese Taipei", "Yemen", "Malaysia", "Lebanon", "Vanuatu", "Thailand", "Tajikistan", "Sri Lanka", "Pakistan", "New Caledonia", "Bangladesh", "Afghanistan", "Qatar", "Oman", "Kuwait", "Bahrain", "Vietnam"],
};
export const CONTINENT_LABEL = { europe: "Europe", southAmerica: "South America", northAmerica: "North & Central America", africa: "Africa", asia: "Asia & Oceania" };
const NATION_CONTINENT = {};
Object.entries(CONTINENT_NATIONS).forEach(([cont, list]) => list.forEach((n) => (NATION_CONTINENT[n] = cont)));

/** Continent key of a nationality ("Brazil" → "southAmerica"), or null. */
export const continentOf = (nation) => (nation ? NATION_CONTINENT[String(nation).trim()] || null : null);

const NATION_ALIAS = { USA: "United States", Turkey: "Türkiye", "South Korea": "Korea Republic", China: "China PR", Ireland: "Republic of Ireland", UAE: "United Arab Emirates" };
const sameNation = (a, b) => {
  const x = NATION_ALIAS[a] || a;
  const y = NATION_ALIAS[b] || b;
  return !!x && x === y;
};

/** The manager's country as a nationality ("England", "United States", ...). */
export function homeNation(state) {
  const country = state?.world?.meta?.[state?.world?.userLeague]?.country || state?.leagueData?.country || "";
  const wc = WORLD_COUNTRIES.find((c) => c.country === country);
  if (wc?.nationality) return NATION_ALIAS[wc.nationality] || wc.nationality;
  if (country) return NATION_ALIAS[country] || country;
  // Unknown league: the most common nationality in the manager's squad
  const counts = {};
  (myTeam(state)?.players || []).forEach((p) => p.nationality && (counts[p.nationality] = (counts[p.nationality] || 0) + 1));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return top ? NATION_ALIAS[top[0]] || top[0] : "England";
}

/** Where a trip of this scope goes, in words ("England", "Europe", "the world"). */
export function scopeArea(state, scope) {
  const home = homeNation(state);
  if (scope === "country") return home;
  if (scope === "continent") return CONTINENT_LABEL[continentOf(home)] || "your continent";
  return "the world";
}

// ─────────────────────────────────────────────────────────────────────────────
// The pool of players a trip searches
// ─────────────────────────────────────────────────────────────────────────────

const SNAP_KEYS = ["id", "name", "position", "originalPositions", "age", "overall", "potential", "value", "wage", "nationality", "teamId", "teamName", "teamColor", "pace", "shooting", "passing", "defending", "dribbling", "physical"];
/** The compact copy of a player a report keeps. */
export function playerSnap(p) {
  const o = {};
  SNAP_KEYS.forEach((k) => {
    if (p?.[k] !== undefined && p?.[k] !== null && p?.[k] !== "") o[k] = p[k];
  });
  o.id = String(p?.id ?? "");
  return o;
}

/**
 * Pool from database player rows (as getTransferMarketPlayers returns them),
 * named the way the Transfers screen names them, with the live players of the
 * league's clubs (current age, rating, club) taking the place of their rows.
 * The manager's own players are left out.
 */
export function buildPool(state, rows = []) {
  const realNames = state?.realNames !== false;
  const leagueTeams = Object.fromEntries((state?.teams || []).map((t) => [String(t.id), t]));
  const worldTeams = state?.world?.teams || {};
  const own = String(state?.playerTeam ?? "");
  const byId = new Map();
  (rows || []).forEach((r) => {
    const tid = String(r.team_id || 0);
    if (tid === own) return;
    const live = leagueTeams[tid];
    const wt = worldTeams[tid];
    const realName = r.short_name || r.long_name || "Unknown";
    const realTeam = r.team_name || "";
    byId.set(String(r.player_id), {
      id: String(r.player_id),
      name: realNames ? realName : fakePlayerName(realName, r.nationality),
      position: r.position || "MID",
      originalPositions: r.original_positions || "",
      age: r.age || 25,
      overall: r.overall || 50,
      potential: r.potential || r.overall || 50,
      value: r.value_eur || 100000,
      wage: r.wage_eur || 5000,
      nationality: r.nationality || "",
      teamId: tid,
      teamName: realNames ? realTeam || "Unknown" : live?.name || wt?.name || fakeTeamName(realTeam, "") || "Unknown",
      teamColor: live?.teamColor || wt?.color || "",
      pace: r.pace || 50,
      shooting: r.shooting || 50,
      passing: r.passing || 50,
      defending: r.defending || 50,
      dribbling: r.dribbling || 50,
      physical: r.physic || 50,
    });
  });
  (state?.teams || []).forEach((t) => {
    if (String(t.id) === own) return;
    (t.players || []).forEach((p) => {
      if (!p?.id || p.loanedFrom) return;
      byId.set(String(p.id), { ...playerSnap(p), teamId: String(t.id), teamName: t.name, teamColor: t.teamColor || "" });
    });
  });
  return [...byId.values()];
}

/** Does a player match the trip's scope and filters? */
export function matchesMission(p, { scope, filters = {}, home }) {
  if (!p) return false;
  if (scope === "country" && !sameNation(p.nationality, home)) return false;
  if (scope === "continent") {
    const c = continentOf(NATION_ALIAS[home] || home);
    if (!c || continentOf(p.nationality) !== c) return false;
  }
  const f = filters || {};
  if (f.position && f.position !== "ALL" && p.position !== f.position) return false;
  if (f.maxAge && (p.age || 99) > f.maxAge) return false;
  if (f.minPotential && (p.potential || p.overall || 0) < f.minPotential) return false;
  if (f.minOverall && (p.overall || 0) < f.minOverall) return false;
  if (f.maxValue && (p.value || 0) > f.maxValue) return false;
  return true;
}

/**
 * The names a trip brings back: those matching, ranked by what a scout
 * values (potential first, then current ability, a little for youth) with
 * some per-trip noise, more of it for a weaker eye. A trip with a current
 * ability floor (minOverall) is after players ready now: ability counts most.
 */
export function pickFinds(pool, { scope, filters, home, level, seed = "trip" }) {
  const n = intakeCount(scope, level);
  const eye = typeof level === "number" ? level : level?.eye || 0.5;
  const noise = 3 + (5 - eye) * 1.6;
  const readyNow = !!(filters && filters.minOverall);
  const wPot = readyNow ? 0.35 : 0.7;
  const scored = (pool || [])
    .filter((p) => matchesMission(p, { scope, filters, home }))
    .map((p) => {
      const pot = p.potential || p.overall || 0;
      const youth = Math.max(0, 23 - (p.age || 23)) * (readyNow ? 0.3 : 0.6);
      return { p, score: pot * wPot + (p.overall || 0) * (1 - wPot) + youth + (hash01(`${seed}|${p.id}`) - 0.5) * 2 * noise };
    })
    .sort((a, b) => b.score - a.score || String(a.p.id).localeCompare(String(b.p.id)));
  return scored.slice(0, n).map((x) => playerSnap(x.p));
}

// ─────────────────────────────────────────────────────────────────────────────
// State helpers
// ─────────────────────────────────────────────────────────────────────────────

export const scoutingOf = (state) => (state?.scouting && typeof state.scouting === "object" ? state.scouting : {});
export const activeMission = (state) => scoutingOf(state).mission || null;
export const lastReport = (state) => scoutingOf(state).report || null;

/** How many players in `pool` a trip of this scope and these filters could find. */
export function matchCount(pool, { scope, filters, home }) {
  let n = 0;
  (pool || []).forEach((p) => {
    if (matchesMission(p, { scope, filters, home })) n++;
  });
  return n;
}

/**
 * Why a trip can't start right now, or null. Always a reason the manager can
 * act on. With `opts.pool` (and `opts.filters`), or `opts.fits`, it also says
 * when nobody fits; an empty or missing pool (still loading) is not a block.
 * @returns {null | { code, text }} with code "scope" | "scout" | "away" | "money" | "filters"
 */
export function missionBlockInfo(state, scope, opts = {}) {
  if (!SCOPES[scope]) return { code: "scope", text: "Pick where to send the scout." };
  if (!scoutLevel(state).stars) return { code: "scout", text: "Hire a scout first — the Club Office has candidates." };
  const m = activeMission(state);
  if (m) return { code: "away", text: `A trip is already under way (${plural(Math.max(1, m.weeksLeft || 1), "week")} left).` };
  const cost = missionCost(state, scope);
  const budget = myTeam(state)?.budget || 0;
  if (budget < cost) return { code: "money", text: `Not enough money — ${formatMoney(cost - budget)} short.` };
  // `opts.fits` (a count the caller already has) saves a second pass over the pool
  const fits = Number.isFinite(opts.fits)
    ? opts.fits
    : Array.isArray(opts.pool) && opts.pool.length
      ? matchCount(opts.pool, { scope, filters: opts.filters || {}, home: homeNation(state) })
      : null;
  if (fits === 0) return { code: "filters", text: `No players match these filters in ${scopeArea(state, scope)}. Widen the search or drop a condition.` };
  return null;
}

/** Why a trip can't start right now (text), or null. */
export function missionBlock(state, scope, opts) {
  const b = missionBlockInfo(state, scope, opts);
  return b ? b.text : null;
}

/** Record closer reads (keeping the tighter of old and new), capped in size. */
export function addKnowledge(map, ids, w, at) {
  const next = { ...(map && typeof map === "object" ? map : {}) };
  ids.forEach((id) => {
    const k = String(id);
    const old = next[k];
    next[k] = { w: old && Number.isFinite(old.w) ? Math.min(old.w, w) : w, at };
  });
  const keys = Object.keys(next);
  if (keys.length <= SCOUT_KNOWLEDGE_CAP) return next;
  keys
    .sort((a, b) => (next[a].at || 0) - (next[b].at || 0))
    .slice(0, keys.length - SCOUT_KNOWLEDGE_CAP)
    .forEach((k) => delete next[k]);
  return next;
}

/** The club's closer read on a player, or null. */
export const knowledgeOf = (state, id) => {
  const k = state?.scoutKnowledge?.[String(id)];
  return k && Number.isFinite(k.w) ? k : null;
};

/** The live player (and club) if he's in a league squad, else null. */
export function livePlayer(state, id) {
  for (const t of state?.teams || []) {
    const p = (t.players || []).find((x) => String(x.id) === String(id));
    if (p) return { player: p, team: t };
  }
  return null;
}


/** START_SCOUT_MISSION { scope, filters, pool } — pay up and send the scout. */
function startMission(s, p = {}) {
  const scope = p.scope;
  if (missionBlock(s, scope)) return s;
  const level = scoutLevel(s);
  const home = homeNation(s);
  const f = p.filters || {};
  const filters = {
    position: POSITIONS.includes(f.position) ? f.position : "ALL",
    maxAge: Number.isFinite(f.maxAge) ? f.maxAge : null,
    minPotential: Number.isFinite(f.minPotential) ? f.minPotential : null,
    minOverall: Number.isFinite(f.minOverall) ? f.minOverall : null,
    maxValue: Number.isFinite(f.maxValue) && f.maxValue > 0 ? Math.round(f.maxValue) : null,
  };
  // Nobody in the pool fits: no trip (the money would be wasted)
  if (missionBlock(s, scope, { pool: p.pool, filters })) return s;
  const cost = missionCost(s, scope);
  const now = absWeek(s);
  const id = `scout_${now}_${(scoutingOf(s).trips || 0) + 1}`;
  const finds = pickFinds(p.pool || [], { scope, filters, home, level, seed: id });
  const mission = {
    id,
    scope,
    area: scopeArea(s, scope),
    home,
    filters,
    cost,
    weeks: missionWeeks(scope),
    weeksLeft: missionWeeks(scope),
    lastTick: now,
    season: s.currentSeason || 1,
    week: s.currentWeek || 1,
    scoutName: level.name,
    eye: level.eye,
    w: knowledgeWidth(level.eye),
    finds,
  };
  const next = { ...s, scouting: { ...scoutingOf(s), mission, report: null, trips: (scoutingOf(s).trips || 0) + 1 } };
  return pay(next, -cost, "staff", `Scouting trip: ${mission.area} (${plural(mission.weeks, "week")})`);
}

/** CANCEL_SCOUT_MISSION — call the scout home. The money is spent. */
function cancelMission(s) {
  if (!activeMission(s)) return s;
  return { ...s, scouting: { ...scoutingOf(s), mission: null } };
}

export function scoutReducer(s, action) {
  switch (action?.type) {
    case scoutActions.START_SCOUT_MISSION:
      return startMission(s, action.payload);
    case scoutActions.CANCEL_SCOUT_MISSION:
      return cancelMission(s);
    default:
      return s;
  }
}

/**
 * The weekly tick (ADVANCE_WEEK): a week off the trip, once per week however
 * often it's called. When the trip is over the report is filed, the closer
 * reads are kept and a mail says the scout is back.
 */
export function scoutWeek(s) {
  const m = activeMission(s);
  if (!m) return s;
  const now = absWeek(s);
  if (m.lastTick === now) return s;
  const weeksLeft = Math.max(0, (m.weeksLeft ?? 1) - 1);
  if (weeksLeft > 0) return { ...s, scouting: { ...scoutingOf(s), mission: { ...m, weeksLeft, lastTick: now } } };
  return finishMission(s, m);
}

function finishMission(s, m) {
  // Fresh details for players in league squads (age, rating, club may have changed)
  const players = (m.finds || []).map((snap) => {
    const live = livePlayer(s, snap.id);
    return live ? { ...playerSnap(live.player), teamId: String(live.team.id), teamName: live.team.name, teamColor: live.team.teamColor || "" } : snap;
  }).filter((x) => String(x.teamId) !== String(s.playerTeam));
  const now = absWeek(s);
  const report = {
    id: m.id,
    scope: m.scope,
    area: m.area,
    filters: m.filters,
    scoutName: m.scoutName,
    w: m.w,
    season: s.currentSeason || 1,
    week: s.currentWeek || 1,
    startedSeason: m.season,
    startedWeek: m.week,
    players,
  };
  let next = {
    ...s,
    scouting: { ...scoutingOf(s), mission: null, report },
    scoutKnowledge: addKnowledge(s.scoutKnowledge, players.map((p) => p.id), m.w, now),
  };
  const who = m.scoutName || "Your scout";
  const names = players.slice(0, 5).map((p) => `${p.name} (${p.position}, ${p.age})`).join(", ");
  const body = players.length
    ? `${who} is back from ${m.area} with ${plural(players.length, "name")} worth a look${names ? `: ${names}${players.length > 5 ? " and more" : ""}` : ""}. The full report is on the Scout screen, and their closer reads now show in the Transfers market too.`
    : `${who} is back from ${m.area} but found nobody who fits what you asked for. Try a wider search or fewer conditions.`;
  const mail = {
    id: `mail_scout_${m.id}`,
    subject: players.length ? `Scout report: ${plural(players.length, "player")} from ${m.area}` : `Scout report: nothing from ${m.area}`,
    body,
    type: "transfer",
    read: false,
    week: s.currentWeek,
    season: s.currentSeason,
    timestamp: Date.now(),
    link: { screen: "Scout" },
    data: { kind: "scoutReport", missionId: m.id, count: players.length },
  };
  next = { ...next, mailbox: [mail, ...(next.mailbox || []).filter((x) => x.id !== mail.id)].slice(0, 200) };
  return next;
}
