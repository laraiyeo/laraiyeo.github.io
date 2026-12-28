/**
 * realNames.js
 *
 * Turn an unlicensed save (look-alike club / player / competition names,
 * generated crests: fictional.js) into a licensed one in place, from the
 * Settings screen, without starting a new career.
 *
 * The database reads are async, so the screen loads the rows first
 * (collectRealNameIds → database rows) and dispatches APPLY_REAL_NAMES with
 * them; applyRealNames() is pure and does the rest.
 *
 * What changes: every club that comes from the database gets its real name,
 * short name and logo; every database player his real name and face; leagues,
 * European competitions and national cups their real names. Names stored
 * elsewhere (standings, results, match events, player club history, transfer
 * history, awards, mail data, scout reports, career archive…) follow: by id
 * where the record carries one, otherwise by exact string match when the
 * look-alike name is unambiguous. Free text (mail bodies) is left as it is.
 *
 * What stays: the manager's own custom club and anything he renamed (Club
 * Look), generated clubs the database doesn't cover, and every player that
 * isn't a database player (academy graduates, regens, generated squads,
 * created players) — none of those have a real name to go back to.
 */
import { fictionalizePlayerRow, fakeTeamName } from "./fictional";
import { ALL_TIERS, TIER_BY_KEY, fictionalLeagueName, fictionalLeagueShort, fictionalCupName, lineupClub } from "../data/worldLeagues";
import { editionOf } from "./edition";
import { EURO_COMPS, NATION_CUP_NAMES, fallbackClub } from "./competitions";
import { SUPER_CUP_DEFS, superCupName } from "./superCups";
import { cupName, leagueCupName } from "./cup";

// Database player ids; generated squads start at 9,000,000 (world.js)
const isDbPlayerId = (x) => {
  const s = String(x ?? "");
  return /^\d+$/.test(s) && Number(s) < 9000000;
};
const isNumericId = (x) => /^\d+$/.test(String(x ?? ""));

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

/** Player ids (database ones) the save refers to: the rows applyRealNames needs. */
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
    if (v.id != null && looksPlayer(v) && isDbPlayerId(v.id)) players.add(String(v.id));
    for (const [k] of PLAYER_PAIRS) if (v[k] != null && isDbPlayerId(v[k])) players.add(String(v[k]));
    for (const [k] of TEAM_PAIRS) if (v[k] != null && isNumericId(v[k])) teams.add(String(v[k]));
    for (const k in v) {
      const x = v[k];
      if (x && typeof x === "object") walk(x);
    }
  };
  walk(state);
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

/** Exact-string map that drops any key two different values claim, and protected keys. */
function stringMap(pairs, protectedKeys) {
  const out = new Map();
  const bad = new Set();
  for (const [from, to] of pairs) {
    if (!from || from === to || bad.has(from)) continue;
    if (out.has(from) && out.get(from) !== to) {
      out.delete(from);
      bad.add(from);
      continue;
    }
    out.set(from, to);
  }
  for (const k of protectedKeys) out.delete(k);
  return out;
}

/**
 * The save with real names, short names, logos and faces.
 * @param rows.teams    database team rows (team_id, team_name, display_name, short_name, symbolic_name, team_logo_url, team_color)
 * @param rows.players  database player rows (player_id, short_name, long_name, nationality, player_face_url)
 */
export function applyRealNames(state, { teams: teamRows = [], players: playerRows = [] } = {}) {
  if (!state || usesRealNames(state)) return state;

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
    if (real) lineupRows.push({ team_id: t.id, display_name: real.name, short_name: real.short || "", symbolic_name: real.short || "", team_logo_url: real.logo || "", team_color: real.color });
    else customIds.add(String(t.id));
  });
  const fromLineup = new Set(lineupRows.map((r) => String(r.team_id)));

  const teams = new Map(); // id → { real, short, symbolic, logo, fakes:Set }
  for (const r of [...teamRows, ...lineupRows]) {
    const id = String(r?.team_id ?? "");
    if (!(isNumericId(id) || fromLineup.has(id)) || customIds.has(id) || keepIds.has(id)) continue;
    const real = r.display_name || r.team_name;
    if (!real) continue;
    teams.set(id, { real, short: r.short_name || abbr(real), shortName: r.short_name || "", symbolic: r.symbolic_name || "", logo: r.team_logo_url || "", fakes: new Set(), stateFakes: new Set() });
  }
  const noteTeamName = (id, name) => {
    const T = teams.get(String(id));
    if (T && typeof name === "string" && name && name !== T.real) {
      T.fakes.add(name);
      T.stateFakes.add(name);
    }
  };
  const protectedTeam = new Set();
  const noteOtherTeam = (id, name) => {
    if (!teams.has(String(id)) && typeof name === "string" && name) protectedTeam.add(name);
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
  const colorById = new Map([...teamRows, ...lineupRows].map((r) => [String(r?.team_id), r?.team_color]));
  for (const [id, T] of teams) {
    for (const f of [fakeTeamName(T.real, colorById.get(id)), fakeTeamName(T.real, "")]) if (f && f !== T.real) T.fakes.add(f);
  }

  // ── Which players convert ──────────────────────────────────────────────
  const players = new Map(); // id → { realShort, realLong, face, fakeShort, fakeLong }
  for (const r of playerRows) {
    const id = String(r?.player_id ?? "");
    if (!isDbPlayerId(id)) continue;
    const realShort = r.short_name || r.long_name;
    if (!realShort) continue;
    const f = fictionalizePlayerRow(r, {});
    players.set(id, { realShort, realLong: r.long_name || "", face: r.player_face_url || "", fakeShort: f.short_name || f.long_name, fakeLong: f.long_name || "" });
  }
  const isFakePlayer = (v, P) => P && (v.name === P.fakeShort || (v.fullName && v.fullName === P.fakeLong));

  // Names of people who keep theirs (regens, generated squads, staff): never renamed by string
  const protectedPerson = new Set();
  const seen = new Set();
  const scan = (v) => {
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) return v.forEach(scan);
    if (looksPlayer(v) && !isFakePlayer(v, players.get(String(v.id ?? v.playerId)))) {
      protectedPerson.add(v.name);
      if (typeof v.fullName === "string") protectedPerson.add(v.fullName);
    } else if (typeof v.name === "string" && "role" in v) protectedPerson.add(v.name);
    for (const k in v) if (v[k] && typeof v[k] === "object") scan(v[k]);
  };
  scan(state);

  // ── Exact-string maps for names stored without an id ──────────────────
  const teamPairs = [];
  for (const T of teams.values()) for (const f of T.stateFakes) teamPairs.push([f, T.real]);
  const teamStr = stringMap(teamPairs, protectedTeam);
  const playerPairs = [];
  for (const P of players.values()) {
    playerPairs.push([P.fakeShort, P.realShort]);
    // (a one-word name's full name can come out the same as the short one: the short one wins)
    if (P.fakeLong && P.realLong && P.fakeLong !== P.fakeShort) playerPairs.push([P.fakeLong, P.realLong]);
  }
  const playerStr = stringMap(playerPairs, [...protectedPerson, ...protectedTeam, ...teamStr.keys()]);

  const leaguePairs = [];
  for (const t of ALL_TIERS) {
    leaguePairs.push([fictionalLeagueName(t), t.name]);
    if (t.short) leaguePairs.push([fictionalLeagueShort(t), t.short]);
  }
  for (const c of EURO_COMPS) {
    leaguePairs.push([c.fake, c.name]);
    leaguePairs.push([c.fakeFull, c.full]);
  }
  const userCountry = state.world?.meta?.[state.world?.userLeague]?.country || state.leagueData?.country;
  for (const [country, name] of Object.entries(NATION_CUP_NAMES)) if (country !== userCountry) leaguePairs.push([fictionalCupName(country), name]);
  for (const c of Object.values(state.world?.cups?.list || {})) if (c?.country && c.country !== userCountry) leaguePairs.push([fictionalCupName(c.country), NATION_CUP_NAMES[c.country] || `${c.country} Cup`]);
  leaguePairs.push(["Qualify for the Champions Cup", "Qualify for the Champions League"]);
  // Super cups (superCups.js): fixtures, trophies and mails carry the name
  for (const k of [...Object.keys(SUPER_CUP_DEFS), "UEFA"]) leaguePairs.push([superCupName(k, false), superCupName(k, true)]);
  const leagueStr = stringMap(leaguePairs, []);

  const mapString = (s) => teamStr.get(s) ?? playerStr.get(s) ?? leagueStr.get(s) ?? s;

  // ── Copy-on-write walk over the whole save ─────────────────────────────
  const fixObject = (v) => {
    const fix = {};
    // A database player
    if (v.id != null && looksPlayer(v)) {
      const P = players.get(String(v.id));
      if (isFakePlayer(v, P)) {
        fix.name = P.realShort;
        if ("fullName" in v) fix.fullName = P.realLong;
        if ("playerFaceUrl" in v && !v.playerFaceUrl) fix.playerFaceUrl = P.face;
        if ("face" in v && !v.face) fix.face = P.face;
      }
    }
    // A database club
    if (v.id != null && !looksPlayer(v) && (!v.generated || fromLineup.has(String(v.id))) && !v.isCustom) {
      const T = teams.get(String(v.id));
      if (T && typeof v.name === "string" && T.fakes.has(v.name)) {
        fix.name = T.real;
        if ("displayName" in v) fix.displayName = T.real;
        if ("shortName" in v) fix.shortName = T.shortName;
        if ("short" in v) fix.short = T.short;
        if ("symbolicName" in v && !v.symbolicName) fix.symbolicName = T.symbolic;
        // A badge the manager designed stays; the real logo is kept to restore (Club Look)
        if (v.crest) {
          if ("teamLogoUrl" in v && !v.originalLogoUrl && T.logo) fix.originalLogoUrl = T.logo;
        } else {
          if ("teamLogoUrl" in v && !v.teamLogoUrl) fix.teamLogoUrl = T.logo;
          if ("logo" in v && !v.logo) fix.logo = T.logo;
          if ("logoUrl" in v && !v.logoUrl) fix.logoUrl = T.logo;
        }
      }
    }
    for (const [idKey, fields] of PLAYER_PAIRS) {
      if (v[idKey] == null) continue;
      const P = players.get(String(v[idKey]));
      if (!P) continue;
      for (const f of fields) {
        if (f in fix) continue;
        if (v[f] === P.fakeShort) fix[f] = P.realShort;
        else if (P.fakeLong && v[f] === P.fakeLong) fix[f] = P.realLong;
      }
      if (idKey === "playerId") {
        if ("playerFaceUrl" in v && !v.playerFaceUrl && (v.name === P.fakeShort || v.playerName === P.fakeShort)) fix.playerFaceUrl = P.face;
        if ("face" in v && !v.face && (v.name === P.fakeShort || v.playerName === P.fakeShort)) fix.face = P.face;
      }
    }
    for (const [idKey, fields] of TEAM_PAIRS) {
      if (v[idKey] == null) continue;
      const T = teams.get(String(v[idKey]));
      if (!T) continue;
      let hit = false;
      for (const f of fields) {
        if (f in fix || typeof v[f] !== "string") continue;
        if (T.fakes.has(v[f])) {
          fix[f] = T.real;
          hit = true;
        }
      }
      // Club history lines carry the club's logo next to its name
      if (idKey === "teamId" && (hit || T.real === v.teamName) && "teamLogoUrl" in v && !v.teamLogoUrl) fix.teamLogoUrl = T.logo;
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

  let s = walk(state);

  // ── Competitions by key ────────────────────────────────────────────────
  if (s.world) {
    const w = { ...s.world, realNames: true };
    if (w.meta) {
      w.meta = Object.fromEntries(
        Object.entries(w.meta).map(([k, m]) => {
          const t = TIER_BY_KEY[k];
          return [k, t && m && !m.custom ? { ...m, name: t.name, short: t.short } : m];
        }),
      );
    }
    if (w.europe?.comps) {
      w.europe = {
        ...w.europe,
        comps: Object.fromEntries(
          Object.entries(w.europe.comps).map(([k, c]) => {
            const def = EURO_COMPS.find((d) => d.key === (c?.key || k));
            return [k, def && c ? { ...c, name: def.name, full: def.full } : c];
          }),
        ),
      };
    }
    if (w.cups?.list) {
      w.cups = {
        ...w.cups,
        list: Object.fromEntries(Object.entries(w.cups.list).map(([k, c]) => [k, c?.country ? { ...c, name: NATION_CUP_NAMES[c.country] || `${c.country} Cup` } : c])),
      };
    }
    if (w.superCups?.list) {
      w.superCups = { ...w.superCups, list: Object.fromEntries(Object.entries(w.superCups.list).map(([k, c]) => [k, c ? { ...c, name: superCupName(k, true) } : c])) };
    }
    s = { ...s, world: w };
  }
  const tier = TIER_BY_KEY[s.leagueData?.leagueId];
  if (tier) s = { ...s, leagueData: { ...s.leagueData, leagueName: tier.name, leagueShortName: tier.short || s.leagueData.leagueShortName || "" } };
  s = { ...s, realNames: true };

  // The manager's own cup takes the real cup name (it depends on the league name above)
  const oldCup = fictionalCupName(userCountry);
  let realCup = null;
  try {
    realCup = cupName(s);
  } catch (e) {
    realCup = null;
  }
  const oldLeagueCup = s.leagueCup?.name;
  const realLeagueCup = oldLeagueCup ? leagueCupName(s) : null;
  if ((realCup && realCup !== oldCup) || (realLeagueCup && realLeagueCup !== oldLeagueCup)) {
    const cupWalk = (v) => {
      if (v === oldCup) return realCup || v;
      if (oldLeagueCup && v === oldLeagueCup) return realLeagueCup;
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

  // A club the manager renamed keeps its name; its real logo is there to restore in Club Look
  const mine = (s.teams || []).find((t) => t.id === s.playerTeam);
  if (mine && keepIds.has(String(mine.id)) && !mine.originalLogoUrl) {
    const row = teamRows.find((r) => String(r?.team_id) === String(mine.id));
    if (row?.team_logo_url) s = { ...s, teams: s.teams.map((t) => (t === mine ? { ...t, originalLogoUrl: row.team_logo_url } : t)) };
  }
  return s;
}
