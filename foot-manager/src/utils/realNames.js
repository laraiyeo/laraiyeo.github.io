/**
 * realNames.js
 *
 * Turn a career's real names on or off in place, from the Settings screen,
 * without starting a new one: look-alike club / player / competition names and
 * generated crests (fictional.js) on one side, the database's names, logos and
 * faces on the other.
 *
 * The database reads are async, so the screen loads the rows first
 * (collectRealNameIds → database rows) and dispatches APPLY_REAL_NAMES or
 * REMOVE_REAL_NAMES with them; applyRealNames() and removeRealNames() are pure
 * and do the rest. Both go through switchNames(), which only swaps the sides.
 *
 * What changes: every club that comes from the database gets the other name,
 * short name and logo; every database player his other name and face; leagues,
 * European competitions and national cups too. Names stored elsewhere
 * (standings, results, match events, player club history, transfer history,
 * awards, mail data, scout reports, career archive…) follow: by id where the
 * record carries one, otherwise by the name itself, on its own or inside a
 * text (mails), when it can only mean one of them.
 *
 * What stays: the manager's own custom club and anything he renamed (Club
 * Look; only its real logo goes and comes back), and every player that isn't a
 * database player (academy graduates, regens, generated squads, created
 * players) — none of those have another name.
 *
 * Several players can share one look-alike name, so turning real names off
 * keeps note of the names it replaced without an id (state.namesBack) and
 * turning them on again reads it.
 */
import { fictionalizePlayerRow, fakeTeamName, uniqueTeamName, fakeShortName } from "./fictional";
import { ALL_TIERS, TIER_BY_KEY, fictionalLeagueName, fictionalLeagueShort, fictionalCupName, lineupClub, tierInEdition } from "../data/worldLeagues";
import { editionOf } from "./edition";
import { EURO_COMPS, NATION_CUP_NAMES, euroCompName, fallbackClub, nationCupName } from "./competitions";
import { SUPER_CUP_DEFS, superCupName } from "./superCups";
import { cupName, leagueCupName } from "./cup";
import { LEAGUE_CUP_RULES } from "../data/cupRules";
import { TOURNAMENTS } from "../data/tournamentData";

// Database player ids; generated squads start at 9,000,000 (world.js)
const isDbPlayerId = (x) => {
  const s = String(x ?? "");
  return /^\d+$/.test(s) && Number(s) < 9000000;
};
const isNumericId = (x) => /^\d+$/.test(String(x ?? ""));
// A retired player's successor waits under his id and name until he gets his own ("146296_r2026", pendingRegens)
const baseId = (x) => String(x ?? "").replace(/_r\d+$/, "");

const looksPlayer = (v) => typeof v.name === "string" && ("position" in v || "overall" in v) && !Array.isArray(v.players);

// Player ids paired with the name fields that hold that player's name
const PLAYER_PAIRS = [
  ["playerId", ["player", "name", "playerName", "n", "fullName"]],
  ["assistId", ["assist", "assistName"]],
  ["playerInId", ["playerIn", "player"]],
  ["playerOutId", ["playerOut"]],
  ["id", ["n"]], // match report lines (mailReport.js): { id, n, p, r }
];
// Club ids paired with the fields that hold that club's name
const TEAM_PAIRS = [
  ["teamId", ["teamName", "team", "name", "club"]],
  ["fromTeamId", ["fromTeam", "fromTeamName"]],
  ["toTeamId", ["toTeam", "toTeamName"]],
  ["opponentId", ["opponent", "opponentName"]],
  ["rivalId", ["rivalName"]],
  ["parentTeamId", ["parentTeamName", "parentTeam"]],
  ["loanTeamId", ["loanTeamName", "loanTeam"]],
];

/** Player ids (database ones) the save refers to: the rows the switch needs. */
export function collectRealNameIds(state) {
  const players = new Set();
  const teams = new Set();
  const seen = new Set();
  const walk = (v) => {
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    if (v.id != null && looksPlayer(v) && isDbPlayerId(baseId(v.id))) players.add(baseId(v.id));
    for (const [k] of PLAYER_PAIRS) if (v[k] != null && isDbPlayerId(v[k])) players.add(String(v[k]));
    for (const [k] of TEAM_PAIRS) if (v[k] != null && isNumericId(v[k])) teams.add(String(v[k]));
    for (const k in v) {
      const x = v[k];
      if (x && typeof x === "object") walk(x);
    }
  };
  walk(state);
  Object.keys(state?.knownPlayers || {}).forEach((id) => isDbPlayerId(id) && players.add(id));
  (state?.teams || []).forEach((t) => isNumericId(t.id) && teams.add(String(t.id)));
  (state?.euroTeams || []).forEach((t) => isNumericId(t.id) && teams.add(String(t.id)));
  Object.keys(state?.world?.teams || {}).forEach((id) => isNumericId(id) && teams.add(id));
  return { playerIds: [...players], teamIds: [...teams] };
}

/** Is this save already licensed? */
export const usesRealNames = (state) => state?.realNames !== false && state?.world?.realNames !== false;

// Same three-letter label world.js gives a club without a database short name
const abbr = (name) => {
  const words = String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !/^(FC|CF|CD|SD|AD|UD|SC|AC|US|AS|ASD|LB|SM|EC|Club|Real)$/i.test(w));
  const base = (words[0] || name).toUpperCase();
  return words.length >= 2 && words[0].length < 5 ? (words[0][0] + words[1].slice(0, 2)).toUpperCase() : base.slice(0, 3);
};

/** Exact-string map. A key two different values claim is dropped, or (`first`) keeps the first. */
function stringMap(pairs, protectedKeys, first = false) {
  const out = new Map();
  const bad = new Set();
  for (const [from, to] of pairs) {
    if (!from || !to || from === to || bad.has(from)) continue;
    if (out.has(from) && out.get(from) !== to) {
      if (first) continue;
      out.delete(from);
      bad.add(from);
      continue;
    }
    out.set(from, to);
  }
  for (const k of protectedKeys) out.delete(k);
  return out;
}

// ── Names inside a text ──────────────────────────────────────────────────────
const isWordChar = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c > "\u00bf";
// Names that are also everyday words: only changed when the name stands alone
const PLAIN_WORDS = new Set(["Nice", "Reading", "Sport", "Union", "Real", "Racing", "Sporting", "Young", "Wolves", "Hearts", "Angel", "Best", "Rice", "White", "Brown", "Green", "Black", "King", "Long", "Little", "Wood", "Moon", "Son", "Will", "May", "Mark", "Grant", "Pace", "Hope", "Case", "Cash", "Day", "Win", "Back", "Goal", "Home", "Star", "United", "City", "Central"]);
const firstWord = (s, i = 0) => {
  let e = i;
  while (e < s.length && isWordChar(s[e])) e++;
  // ("B. Saka": the initial alone would match far too much)
  if (e === i + 1 && s[e] === "." && s[e + 1] === " ") {
    e += 2;
    while (e < s.length && isWordChar(s[e])) e++;
  }
  return s.slice(i, e);
};
const isCapital = (c) => !!c && c.toLowerCase() !== c;
/** Is s[i..e] part of a longer name ("Joe Ferreira", "J. Danilo")? */
const inLongerName = (s, i, e) => {
  if (s[e] === " " && isCapital(s[e + 1])) return true;
  const before = /(\S+) $/.exec(s.slice(Math.max(0, i - 24), i))?.[1];
  return !!before && isCapital(before[0]) && (/^.\.$/.test(before) || isWordChar(before[before.length - 1]));
};
/** (text) → the text with every known name in it replaced, longest name first. `people`: the map whose one-word names are players'. */
function textReplacer(maps, onHit, people) {
  const byWord = new Map();
  for (const m of maps) {
    for (const [from, to] of m) {
      if (from.length < 4 || PLAIN_WORDS.has(from)) continue;
      const w = firstWord(from);
      if (!w) continue;
      if (!byWord.has(w)) byWord.set(w, []);
      byWord.get(w).push([from, to, m === people && !from.includes(" ")]);
    }
  }
  for (const list of byWord.values()) list.sort((a, b) => b[0].length - a[0].length);
  return (s) => {
    let out = "";
    let done = 0;
    for (let i = 0; i < s.length; ) {
      if (!isWordChar(s[i]) || (i && isWordChar(s[i - 1]))) {
        i++;
        continue;
      }
      let hit = byWord.get(firstWord(s, i))?.find(([from, , alone]) => s.startsWith(from, i) && !isWordChar(s[i + from.length] || " ") && !(alone && inLongerName(s, i, i + from.length)));
      if (hit) {
        out += s.slice(done, i) + hit[1];
        i += hit[0].length;
        done = i;
        onHit?.(hit);
      } else i++;
    }
    return done ? out + s.slice(done) : s;
  };
}

/**
 * The save with real names, short names, logos and faces.
 * @param rows.teams    database team rows (team_id, team_name, display_name, short_name, symbolic_name, team_logo_url, team_color, team_away_color, avg_overall)
 * @param rows.players  database player rows (player_id, short_name, long_name, nationality, player_face_url)
 */
export const applyRealNames = (state, rows) => (!state || usesRealNames(state) ? state : switchNames(state, rows, true));

/** The save with look-alike names, generated crests and no photos (same rows). */
export const removeRealNames = (state, rows) => (!state || !usesRealNames(state) ? state : switchNames(state, rows, false));

/** Database club rows with the names the divisions correct (worldLeagues.js `rename`: the database has a few clubs mixed up). */
function correctedRows(rows, edition) {
  const names = new Map();
  for (const t of ALL_TIERS) for (const [id, name] of Object.entries(tierInEdition(t, edition)?.rename || {})) names.set(String(id), name);
  return rows.map((r) => {
    const name = names.get(String(r?.team_id));
    return name ? { ...r, team_name: name, display_name: name, short_name: abbr(name), symbolic_name: "", also: [r.display_name, r.team_name] } : r;
  });
}

function switchNames(state, { teams: clubRows = [], players: playerRows = [] } = {}, toReal) {
  const memo = toReal ? state.namesBack || null : null;
  const teamRows = correctedRows(clubRows, editionOf(state));

  // ── Which clubs convert ────────────────────────────────────────────────
  const customIds = new Set();
  const keepIds = new Set(); // renamed by the manager (Club Look)
  (state.teams || []).forEach((t) => {
    if (t.isCustom) customIds.add(String(t.id));
    else if (t.formerNames?.length) keepIds.add(String(t.id));
  });
  // Clubs outside the player data (g_<division>_<place>, eu_<n>): real ones, with made-up squads
  const lineupRows = [];
  Object.values(state.world?.teams || {}).forEach((t) => {
    if (!t?.generated) return;
    const real = t.custom || customIds.has(String(t.id)) ? null : lineupClub(t.id, editionOf(state)) || fallbackClub(t.id);
    if (real) lineupRows.push({ team_id: t.id, display_name: real.name, short_name: real.short || "", symbolic_name: real.short || "", team_logo_url: real.logo || "", team_color: real.color, team_away_color: real.away || t.away });
    else customIds.add(String(t.id));
  });
  const fromLineup = new Set(lineupRows.map((r) => String(r.team_id)));

  // Look-alike names are unique among the clubs of the save, the manager's own league choosing first
  const allRows = [...teamRows, ...lineupRows];
  const fakeOf = new Map();
  if (!toReal) {
    const own = new Set((state.teams || []).map((t) => String(t.id)));
    const here = new Set([...own, ...(state.euroTeams || []).map((t) => String(t.id)), ...Object.keys(state.world?.teams || {})]);
    const rank = (id) => (own.has(id) ? 0 : here.has(id) ? 1 : 2);
    const taken = new Set();
    for (const t of [...(state.teams || []), ...Object.values(state.world?.teams || {})]) if (t && (customIds.has(String(t.id)) || keepIds.has(String(t.id)))) taken.add(t.name);
    [...allRows]
      .sort((a, b) => rank(String(a.team_id)) - rank(String(b.team_id)) || (Number(b.avg_overall) || 0) - (Number(a.avg_overall) || 0) || String(a.team_id).localeCompare(String(b.team_id)))
      .forEach((r) => fakeOf.set(String(r.team_id), uniqueTeamName(r.display_name || r.team_name, r.team_color, r.team_away_color, taken)));
  }

  const teams = new Map(); // id → { to, short, shortName, symbolic, logo, from:Set, said:Set }
  const keepReal = new Map(); // a renamed club's own row
  for (const r of allRows) {
    const id = String(r?.team_id ?? "");
    if (!(isNumericId(id) || fromLineup.has(id)) || customIds.has(id)) continue;
    const real = r.display_name || r.team_name;
    if (!real) continue;
    const fake = fakeOf.get(id);
    const T = toReal
      ? { to: real, short: r.short_name || abbr(real), shortName: r.short_name || "", symbolic: r.symbolic_name || "", logo: r.team_logo_url || "", from: new Set(), said: new Set() }
      : { to: fake, short: fakeShortName(fake, r.short_name || abbr(real)) || abbr(fake), shortName: fakeShortName(fake, r.short_name), symbolic: "", logo: "", from: new Set([real]), said: new Set([real]) };
    if (!toReal) for (const n of [r.team_name, ...(r.also || [])]) if (n) T.from.add(n);
    if (!toReal && r.team_name) T.said.add(r.team_name);
    if (keepIds.has(id)) keepReal.set(id, { T, real, row: r });
    else teams.set(id, T);
  }
  const noteTeamName = (id, name) => {
    const T = teams.get(String(id));
    if (T && typeof name === "string" && name && name !== T.to) {
      T.from.add(name);
      T.said.add(name);
    }
  };
  const protectedTeam = new Set();
  const noteOtherTeam = (id, name) => {
    if (!teams.has(String(id)) && typeof name === "string" && name && keepReal.get(String(id))?.real !== name && !memo?.kept?.[String(id)]?.names.includes(name)) protectedTeam.add(name);
  };
  for (const t of [...(state.teams || []), ...(state.euroTeams || [])]) {
    noteTeamName(t.id, t.name);
    noteTeamName(t.id, t.displayName);
    noteOtherTeam(t.id, t.name);
    noteOtherTeam(t.id, t.displayName);
  }
  for (const [id, t] of Object.entries(state.world?.teams || {})) {
    if (!t) continue;
    if (t.generated && !fromLineup.has(String(id))) noteOtherTeam(`gen:${id}`, t.name);
    else {
      noteTeamName(id, t.name);
      noteOtherTeam(id, t.name);
    }
  }
  // Names the market / scouting derive on the fly (fictional.js) for clubs outside the save
  if (toReal) {
    const colorById = new Map(allRows.map((r) => [String(r?.team_id), r?.team_color]));
    for (const [id, T] of teams) {
      for (const f of [fakeTeamName(T.to, colorById.get(id)), fakeTeamName(T.to, "")]) if (f && f !== T.to) T.from.add(f);
    }
  }

  // ── Which players convert ──────────────────────────────────────────────
  const players = new Map(); // id → { short, long, face, fromShort, fromLong }
  for (const r of playerRows) {
    const id = String(r?.player_id ?? "");
    if (!isDbPlayerId(id)) continue;
    const realShort = r.short_name || r.long_name;
    if (!realShort) continue;
    const f = fictionalizePlayerRow(r, {});
    const real = { short: realShort, long: r.long_name || "" };
    const fake = { short: f.short_name || f.long_name, long: f.long_name || "" };
    const [to, from] = toReal ? [real, fake] : [fake, real];
    players.set(id, { short: to.short, long: to.long, face: toReal ? r.player_face_url || "" : "", fromShort: from.short, fromLong: from.long });
  }
  const isFrom = (v, P) => P && (v.name === P.fromShort || (v.fullName && v.fullName === P.fromLong));
  // (knownPlayers.js keeps its cards under the player's id)
  const cardId = new Map(Object.entries(state.knownPlayers || {}).map(([id, k]) => [k?.card, id]));
  const rowOf = (v) => players.get(baseId(v.id ?? v.playerId ?? cardId.get(v)));

  // Names of people who keep theirs (regens, generated squads, staff): never renamed by string
  const protectedPerson = new Set();
  const seen = new Set();
  const scan = (v) => {
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) return v.forEach(scan);
    if ((looksPlayer(v) || cardId.has(v)) && typeof v.name === "string" && !isFrom(v, rowOf(v))) {
      protectedPerson.add(v.name);
      if (typeof v.fullName === "string") protectedPerson.add(v.fullName);
    } else if (typeof v.name === "string" && "role" in v) protectedPerson.add(v.name);
    for (const k in v) if (v[k] && typeof v[k] === "object") scan(v[k]);
  };
  scan(state);

  // ── Maps for names stored without an id ───────────────────────────────
  // Real → look-alike: two bearers of one real name still have to lose it, so the first in line decides
  // (his own league, then the clubs of the save). Look-alike → real: only a name that means one of them,
  // or one noted when real names were turned off.
  const pair = (real, fake) => (toReal ? [fake, real] : [real, fake]);
  const noted = memo?.said ? Object.entries(memo.said) : [];
  const inSave = [...(state.teams || []), ...(state.euroTeams || []), ...Object.values(state.world?.teams || {})].map((t) => teams.get(String(t?.id))).filter(Boolean);
  const teamPairs = [];
  for (const T of new Set([...inSave, ...teams.values()])) for (const f of T.said) teamPairs.push([f, T.to]);
  // (a renamed club's old name is still told in its history)
  for (const { T, real, row } of keepReal.values()) for (const f of toReal ? [fakeTeamName(real, row.team_color), ...(memo?.kept?.[String(row.team_id)]?.names || [])] : [real]) teamPairs.push([f, T.to]);
  const teamStr = stringMap(teamPairs, protectedTeam, !toReal);
  const playerPairs = [];
  for (const P of players.values()) {
    playerPairs.push([P.fromShort, P.short]);
    // (a one-word name's full name can come out the same as the short one: the short one wins)
    if (P.fromLong && P.long && P.fromLong !== P.fromShort) playerPairs.push([P.fromLong, P.long]);
  }
  const playerStr = stringMap(playerPairs, [...protectedPerson, ...protectedTeam, ...teamStr.keys()], !toReal);
  for (const [from, to] of noted) if (!protectedPerson.has(from) && !protectedTeam.has(from) && !teamStr.has(from)) playerStr.set(from, to);

  const leaguePairs = [];
  const userCountry = state.world?.meta?.[state.world?.userLeague]?.country || state.leagueData?.country;
  // (several countries have a "Premier League": his own first, then the biggest)
  for (const t of [...ALL_TIERS].sort((a, b) => (b.country === userCountry) - (a.country === userCountry))) {
    const e = tierInEdition(t, editionOf(state)) || t;
    leaguePairs.push(pair(e.name, fictionalLeagueName(t)));
    if (e.short) leaguePairs.push(pair(e.short, fictionalLeagueShort(t)));
  }
  for (const c of EURO_COMPS) {
    leaguePairs.push(pair(c.full, c.fakeFull));
    leaguePairs.push(pair(c.name, c.fake));
  }
  for (const [country, name] of Object.entries(NATION_CUP_NAMES)) if (country !== userCountry) leaguePairs.push(pair(name, fictionalCupName(country)));
  for (const c of Object.values(state.world?.cups?.list || {})) if (c?.country && c.country !== userCountry) leaguePairs.push(pair(NATION_CUP_NAMES[c.country] || `${c.country} Cup`, fictionalCupName(c.country)));
  for (const [country, rule] of Object.entries(LEAGUE_CUP_RULES)) if (rule?.name && country !== userCountry) leaguePairs.push(pair(rule.name, `${country} League Cup`));
  leaguePairs.push(pair("Qualify for the Champions League", "Qualify for the Champions Cup"));
  // Super cups (superCups.js): fixtures, trophies and mails carry the name
  for (const k of [...Object.keys(SUPER_CUP_DEFS), "UEFA"]) leaguePairs.push(pair(superCupName(k, true), superCupName(k, false)));
  const leagueStr = stringMap(leaguePairs, [], !toReal);
  // Summer tournaments: "FIFA World Cup 2026"
  const cupStr = stringMap(Object.values(TOURNAMENTS).flatMap((d) => [pair(...d.names), pair(...d.short)]), [], !toReal);

  const said = {}; // look-alike → real, for the names replaced without an id
  const clash = new Set(); // look-alikes that stood for two people
  const texts = []; // [text now, text before, the look-alikes in it]
  let used = [];
  const note = ([from, to]) => {
    if (toReal || playerStr.get(from) !== to) return;
    used.push(to);
    if (clash.has(to)) return;
    if (said[to] && said[to] !== from) {
      delete said[to];
      clash.add(to);
    } else said[to] = from;
  };
  const alikes = toReal ? null : textReplacer([new Map([...players.values()].flatMap((P) => [[P.short, "?"], [P.long || P.short, "?"]]))]);
  const inText = textReplacer([teamStr, playerStr, leagueStr, cupStr], note, playerStr);
  const pictures = new Set();
  if (!toReal) {
    for (const r of allRows) if (r.team_logo_url) pictures.add(r.team_logo_url);
    for (const r of playerRows) if (r.player_face_url) pictures.add(r.player_face_url);
  }
  const mapString = (s) => {
    if (s.length < 2) return s;
    const before = memo?.texts?.[s];
    if (before) return before;
    const whole = teamStr.get(s) ?? playerStr.get(s) ?? leagueStr.get(s);
    if (whole !== undefined) {
      note([s, whole]);
      return whole;
    }
    if (pictures.has(s)) return "";
    if (s.length < 6 || s.indexOf(" ") < 0 || protectedPerson.has(s) || protectedTeam.has(s)) return s;
    used = [];
    const out = inText(s);
    if (toReal) return out;
    const plain = out.replace(/\b(?:UEFA|FIFA) (?=[A-Z])/g, "");
    if (plain !== s) texts.push([plain, s, plain === out ? used : null]);
    // (someone else's name that would be taken for a look-alike on the way back)
    else if (alikes(s) !== s) texts.push([s, s, null]);
    return plain;
  };
  /** A logo or a face field: the real one goes where there is none, or it goes. */
  const picture = (fix, v, field, url) => {
    if (field in v && (toReal ? !v[field] : v[field])) fix[field] = url;
  };

  const FACES = ["playerFaceUrl", "face", "faceUrl"];
  const logoByName = new Map([...teams.values()].map((T) => [T.to, T.logo]));

  // ── Copy-on-write walk over the whole save ─────────────────────────────
  const fixObject = (v) => {
    const fix = {};
    // A database player (or a short record of one: { id, name })
    if (cardId.has(v) || (v.id != null && typeof v.name === "string")) {
      const P = rowOf(v);
      if (isFrom(v, P)) {
        fix.name = P.short;
        if ("fullName" in v) fix.fullName = P.long;
        // (his successor doesn't get his photo)
        if (!toReal || baseId(v.id) === String(v.id ?? "")) for (const f of FACES) picture(fix, v, f, P.face);
      }
      // (a free agent's last club, told by name only)
      if (looksPlayer(v) && v.teamId == null && typeof v.teamName === "string") picture(fix, v, "teamLogoUrl", logoByName.get(teamStr.get(v.teamName) ?? v.teamName) || "");
    }
    // A database club
    if (v.id != null && !looksPlayer(v) && (!v.generated || fromLineup.has(String(v.id))) && !v.isCustom) {
      const T = teams.get(String(v.id));
      if (T && typeof v.name === "string" && T.from.has(v.name)) {
        fix.name = T.to;
        if ("displayName" in v) fix.displayName = T.to;
        if ("shortName" in v) fix.shortName = T.shortName;
        if ("short" in v) fix.short = T.short;
        picture(fix, v, "symbolicName", T.symbolic);
        // A badge the manager designed stays; the real logo is kept to restore (Club Look)
        if (v.crest) {
          if (!toReal) picture(fix, v, "originalLogoUrl", "");
          else if ("teamLogoUrl" in v && !v.originalLogoUrl && T.logo) fix.originalLogoUrl = T.logo;
        } else for (const f of ["teamLogoUrl", "logo", "logoUrl"]) picture(fix, v, f, T.logo);
      }
    }
    for (const [idKey, fields] of PLAYER_PAIRS) {
      if (v[idKey] == null) continue;
      const P = players.get(String(v[idKey]));
      if (!P) continue;
      for (const f of fields) {
        if (f in fix) continue;
        if (v[f] === P.fromShort) fix[f] = P.short;
        else if (P.fromLong && v[f] === P.fromLong) fix[f] = P.long;
      }
      if (idKey === "playerId" && (v.name === P.fromShort || v.playerName === P.fromShort)) {
        for (const f of FACES) picture(fix, v, f, P.face);
      }
    }
    for (const [idKey, fields] of TEAM_PAIRS) {
      if (v[idKey] == null) continue;
      const T = teams.get(String(v[idKey]));
      if (!T) continue;
      let hit = false;
      for (const f of fields) {
        if (f in fix || typeof v[f] !== "string") continue;
        if (T.from.has(v[f])) {
          fix[f] = T.to;
          hit = true;
        }
      }
      // Club history lines carry the club's logo next to its name
      if (idKey === "teamId" && (hit || T.to === v.teamName)) for (const f of ["teamLogoUrl", "teamLogo"]) picture(fix, v, f, T.logo);
      if (hit && (idKey === "fromTeamId" || idKey === "toTeamId")) picture(fix, v, idKey.replace("TeamId", "TeamLogoUrl"), T.logo);
    }
    return fix;
  };

  const walk = (v) => {
    if (typeof v === "string") return mapString(v);
    if (!v || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      let out = null;
      for (let i = 0; i < v.length; i++) {
        const n = walk(v[i]);
        if (n !== v[i]) {
          if (!out) out = v.slice();
          out[i] = n;
        }
      }
      return out || v;
    }
    const fix = fixObject(v);
    let out = null;
    for (const k of Object.keys(v)) {
      const cur = v[k];
      const n = k in fix ? fix[k] : walk(cur);
      if (n !== cur) {
        if (!out) out = { ...v };
        out[k] = n;
      }
    }
    for (const k of Object.keys(fix)) {
      if (!(k in v)) {
        if (!out) out = { ...v };
        out[k] = fix[k];
      }
    }
    return out || v;
  };

  const { namesBack: _old, ...from } = state;
  let s = walk(from);

  // ── Competitions by key ────────────────────────────────────────────────
  if (s.world) {
    const w = { ...s.world, realNames: toReal };
    if (w.meta) {
      w.meta = Object.fromEntries(
        Object.entries(w.meta).map(([k, m]) => {
          const t = TIER_BY_KEY[k];
          if (!t || !m || m.custom) return [k, m];
          const e = tierInEdition(t, editionOf(state)) || t;
          return [k, toReal ? { ...m, name: e.name, short: e.short } : { ...m, name: fictionalLeagueName(t), short: fictionalLeagueShort(t) }];
        }),
      );
    }
    if (w.europe?.comps) {
      w.europe = {
        ...w.europe,
        comps: Object.fromEntries(
          Object.entries(w.europe.comps).map(([k, c]) => {
            const def = EURO_COMPS.find((d) => d.key === (c?.key || k));
            return [k, def && c ? { ...c, name: euroCompName(def, toReal), full: euroCompName(def, toReal, true) } : c];
          }),
        ),
      };
    }
    if (w.cups?.list) {
      w.cups = { ...w.cups, list: Object.fromEntries(Object.entries(w.cups.list).map(([k, c]) => [k, c?.country ? { ...c, name: nationCupName(c.country, toReal) } : c])) };
    }
    if (w.superCups?.list) {
      w.superCups = { ...w.superCups, list: Object.fromEntries(Object.entries(w.superCups.list).map(([k, c]) => [k, c ? { ...c, name: superCupName(k, toReal) } : c])) };
    }
    s = { ...s, world: w };
  }
  const tier = TIER_BY_KEY[s.leagueData?.leagueId];
  if (tier) {
    const e = tierInEdition(tier, editionOf(state)) || tier;
    s = { ...s, leagueData: { ...s.leagueData, leagueName: toReal ? e.name : fictionalLeagueName(tier), leagueShortName: (toReal ? e.short : fictionalLeagueShort(tier)) || s.leagueData.leagueShortName || "" } };
  }
  // (a league's own logo; the only one without a row to take it from again)
  if (!toReal && s.leagueData?.leagueLogoUrl) s = { ...s, leagueData: { ...s.leagueData, leagueLogoUrl: "" } };
  else if (memo?.leagueLogo && s.leagueData && s.leagueData.leagueId === memo.leagueId) s = { ...s, leagueData: { ...s.leagueData, leagueLogoUrl: memo.leagueLogo } };
  s = { ...s, realNames: toReal };

  // The manager's own cups take the other cup name (it depends on the league name above)
  const nameOf = (fn, x) => {
    try {
      return fn(x) || null;
    } catch (e) {
      return null;
    }
  };
  const ownCups = stringMap([[toReal ? fictionalCupName(userCountry) : nameOf(cupName, state), nameOf(cupName, s)], [toReal ? state.leagueCup?.name : nameOf(leagueCupName, state), nameOf(leagueCupName, s)]], [], true);
  if (ownCups.size) {
    const inCupText = textReplacer([ownCups]);
    const cupWalk = (v) => {
      if (typeof v === "string") return ownCups.get(v) ?? (v.length > 6 && v.indexOf(" ") > 0 ? inCupText(v) : v);
      if (!v || typeof v !== "object") return v;
      if (Array.isArray(v)) {
        let out = null;
        v.forEach((x, i) => {
          const n = cupWalk(x);
          if (n !== x) (out = out || v.slice())[i] = n;
        });
        return out || v;
      }
      let out = null;
      for (const k of Object.keys(v)) {
        const n = cupWalk(v[k]);
        if (n !== v[k]) (out = out || { ...v })[k] = n;
      }
      return out || v;
    };
    s = cupWalk(s);
  }

  // A club the manager renamed keeps its name. Its real logo goes with the real names and comes back with
  // them; one renamed under a look-alike name finds it in Club Look
  const kept = {};
  if (keepReal.size) {
    const setLogo = (id, logo, original) => {
      s = { ...s, teams: s.teams.map((t) => (String(t.id) === id ? { ...t, teamLogoUrl: logo, originalLogoUrl: original } : t)) };
      const w = s.world?.teams?.[id];
      if (w) s = { ...s, world: { ...s.world, teams: { ...s.world.teams, [id]: { ...w, logo } } } };
    };
    for (const [id, { T, row }] of keepReal) {
      const t = state.teams.find((x) => String(x.id) === id);
      if (!toReal) {
        kept[id] = { logo: !!t.teamLogoUrl, names: [T.to] };
        setLogo(id, "", "");
      } else if (row.team_logo_url) {
        const shown = memo?.kept?.[id]?.logo && !t.crest;
        if (shown) setLogo(id, row.team_logo_url, t.originalLogoUrl || "");
        else if (id === String(s.playerTeam) && !t.originalLogoUrl) setLogo(id, t.teamLogoUrl || "", row.team_logo_url);
      }
    }
  }
  // Texts whose look-alikes can't be told apart later are kept as they were
  const keptTexts = {};
  if (!toReal) for (const [now, before, names] of texts.slice(-4000)) if (!names || names.some((n) => clash.has(n) || protectedPerson.has(n))) keptTexts[now] = before;
  if (!toReal) s.namesBack = { said, texts: keptTexts, kept, leagueId: state.leagueData?.leagueId ?? null, leagueLogo: state.leagueData?.leagueLogoUrl || "" };
  return s;
}
