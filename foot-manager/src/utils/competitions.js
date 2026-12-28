/**
 * competitions.js — the continental and national cups that run alongside the
 * world's leagues (all simulated from club strength ratings):
 *
 *   • European trophies (current UEFA format): Champions League, Europa
 *     League and Conference League. 36-club league phase (8 matchdays, 6 in
 *     the Conference League) → 1st–8th straight to the Round of 16, 9th–24th
 *     into two-legged knockout play-offs, 25th–36th out → two-legged Round of
 *     16, quarter- and semi-finals → one-off final. Clubs qualify from the
 *     top divisions of the world's European nations; the rest of each field
 *     is filled with clubs from other European leagues (database clubs when
 *     available, otherwise generated).
 *   • Nations cups: each country's knock-out cup between every club in its
 *     divisions (the manager's own country is the playable cup in cup.js).
 *
 * Pure and deterministic (seeded per season), so the same world always
 * produces the same results.
 */
import { WORLD_COUNTRIES, fictionalCupName, isSecondTeam } from "../data/worldLeagues";
import { activeEdition } from "./edition";
import { CUP_RULES, LEAGUE_CUP_RULES, planCup, cupHome, cupRoundName } from "../data/cupRules";
import { seeded, simulateScore, settleLevel, seededShuffle } from "./sim";
import { hashStr, uniqueTeamName, fakeShortName } from "./fictional";

// ── European trophies ────────────────────────────────────────────────────────
// `fake`/`fakeFull`: the unlicensed names (saves without the licence code)
export const EURO_COMPS = [
  { key: "UCL", name: "Champions League", full: "UEFA Champions League", fake: "Champions Cup", fakeFull: "European Champions Cup", color: "#F5CB25", md: 8, test: /champions league|european champions cup/i },
  { key: "UEL", name: "Europa League", full: "UEFA Europa League", fake: "Euro Trophy", fakeFull: "European Trophy", color: "#23EBE4", md: 8, test: /europa|european trophy/i },
  { key: "UECL", name: "Conference League", full: "UEFA Conference League", fake: "Euro Shield", fakeFull: "European Shield", color: "#B7D42A", md: 6, test: /conference|european shield/i },
];

/** Display name of a European competition for this save (short or full). */
export const euroCompName = (c, realNames = true, full = false) =>
  !c ? "" : realNames === false ? (full ? c.fakeFull : c.fake) : full ? c.full : c.name;

/**
 * Replace real competition brands in a label ("UEFA Champions League (1–4)")
 * with the unlicensed names when the save has no licence.
 */
export function compDisplayName(name, realNames = true) {
  if (realNames !== false || !name) return name;
  let out = String(name);
  for (const c of EURO_COMPS) {
    out = out.replace(new RegExp(c.full.replace(/ /g, "\\s+"), "gi"), c.fakeFull).replace(new RegExp(c.name, "gi"), c.fake);
  }
  return out.replace(/\bUEFA\b\s*/gi, "");
}
export const EURO_FIELD = 36;

/** League places per country: [Champions League, Europa League, Conference League]. */
export const EURO_SLOTS = {
  England: [4, 2, 1],
  Spain: [4, 2, 1],
  Italy: [4, 2, 1],
  Germany: [4, 2, 1],
  France: [3, 2, 1],
  Portugal: [2, 2, 1],
  Netherlands: [2, 2, 1],
  Belgium: [1, 2, 1],
  Turkey: [1, 2, 1],
  Scotland: [1, 1, 1],
  // One club straight into the league phase; best-placed others fill the places that are left (fillPool)
  Greece: [1, 1, 1],
  Czechia: [1, 1, 1],
  Norway: [1, 1, 1],
  Poland: [1, 1, 1],
  Denmark: [1, 1, 1],
  Austria: [1, 0, 1],
  Switzerland: [1, 0, 1],
  Croatia: [1, 0, 1],
  Ukraine: [1, 0, 1],
  Cyprus: [0, 0, 2],
  Sweden: [0, 0, 2],
  Hungary: [0, 0, 1],
  Romania: [0, 0, 1],
  Azerbaijan: [0, 0, 1],
  Ireland: [0, 0, 1],
  Finland: [0, 0, 1],
};

/**
 * 2027-28 access list: the big four send four clubs to the Champions League
 * and one to the Europa League through the table; the domestic cup winner has
 * the second Europa League place (applyCupPlace passes it down the table when
 * that club is already in).
 */
const EURO_SLOTS_28 = { ...EURO_SLOTS, England: [4, 1, 1], Spain: [4, 1, 1], Italy: [4, 1, 1], Germany: [4, 1, 1] };

/** Table destinations (position ranges) for a European top division. */
export function euroDestinations(country, modern = false) {
  const s = (modern ? EURO_SLOTS_28 : EURO_SLOTS)[country];
  if (!s) return null;
  let pos = 1;
  const out = [];
  EURO_COMPS.forEach((c, i) => {
    if (!s[i]) return;
    out.push({ destination: c.full, destination_name: c.full, position_start: pos, position_end: pos + s[i] - 1, color: c.color });
    pos += s[i];
  });
  return out;
}

export const euroCompForDestination = (name) => EURO_COMPS.find((c) => c.test.test(name || "")) || null;

// ── Domestic cup winners → Europa League (UEFA rules) ────────────────────────
/**
 * The domestic cup winner's Europa League place, on top of the league places.
 * The winner always takes the highest competition it is eligible for:
 *  • finished outside the European places (or in a lower division) → Europa
 *    League through the cup;
 *  • in the Conference League place → moves up to the Europa League, and the
 *    Conference League place passes to the best-placed club not yet qualified;
 *  • already in the Champions League / Europa League through the league → it
 *    stays there, and the cup place passes down to the best-placed club not
 *    yet in either (usually the Conference League club, whose place in turn
 *    passes to the next club in the table).
 *
 * @param dest   league destinations (position ranges) of the top division
 * @param order  club ids in finishing order
 * @param cupWinner  the cup winner's id (null: no cup place)
 * @returns { assign: [null, key|null, …] (1-based by position),
 *            cup: { winner, via: "cup"|"UCL"|"UEL", pos, passTo, eclPassTo } | null }
 */
export function applyCupPlace(dest, order, cupWinner, leagueCupWinner = null) {
  const out = nationalCupPlace(dest, order, cupWinner);
  if (leagueCupWinner == null || !out.assign.includes("UECL")) return out;
  // The league cup winners take the Conference League place, unless they are in Europe anyway
  const w = String(leagueCupWinner);
  const pos = order.findIndex((id) => String(id) === w) + 1;
  if ((pos && out.assign[pos]) || (out.cup && !out.cup.pos && out.cup.winner === w)) return out;
  const assign = [...out.assign];
  assign[assign.lastIndexOf("UECL")] = null;
  if (pos) assign[pos] = "UECL";
  return { ...out, assign, leagueCup: { winner: w, pos: pos || null } };
}

function nationalCupPlace(dest, order, cupWinner) {
  const n = (order || []).length;
  const assign = new Array(n + 1).fill(null);
  for (const d of dest || []) {
    const c = euroCompForDestination(d.destination_name || d.destination);
    if (!c) continue;
    for (let p = Math.max(1, d.position_start); p <= Math.min(n, d.position_end); p++) assign[p] = c.key;
  }
  // Only countries with Europa League places have a cup place
  if (cupWinner == null || !assign.includes("UEL")) return { assign, cup: null };
  const w = String(cupWinner);
  const pw = order.findIndex((id) => String(id) === w) + 1;
  const firstFree = () => {
    for (let p = 1; p <= n; p++) if (!assign[p]) return p;
    return 0;
  };
  const cup = { winner: w, via: "cup", pos: pw || null, passTo: null, eclPassTo: null };
  const passConference = () => {
    const r = firstFree();
    if (r) {
      assign[r] = "UECL";
      cup.eclPassTo = String(order[r - 1]);
    }
  };
  const cur = pw ? assign[pw] : null;
  if (cur === "UCL" || cur === "UEL") {
    cup.via = cur;
    let q = 0;
    for (let p = 1; p <= n && !q; p++) if (assign[p] !== "UCL" && assign[p] !== "UEL") q = p;
    if (q) {
      const was = assign[q];
      assign[q] = "UEL";
      cup.passTo = String(order[q - 1]);
      if (was === "UECL") passConference();
    }
  } else if (cur === "UECL") {
    assign[pw] = "UEL";
    passConference();
  } else if (pw) {
    assign[pw] = "UEL";
  }
  return { assign, cup };
}

/**
 * League destinations with the cup winner's Europa League place applied (the
 * table zones once the cup final has been played). Non-European zones
 * (relegation, …) are kept as they are.
 */
export function cupAdjustedDestinations(dest, order, cupWinner, cupName = "Cup", { winner: lcWinner = null, name: lcName = "League Cup" } = {}) {
  const { assign, cup, leagueCup } = applyCupPlace(dest, order, cupWinner, lcWinner);
  if (!cup && !leagueCup) return dest;
  const other = (dest || []).filter((d) => !euroCompForDestination(d.destination_name || d.destination));
  const out = [];
  for (let p = 1; p < assign.length; p++) {
    const k = assign[p];
    if (!k) continue;
    const c = EURO_COMPS.find((x) => x.key === k);
    const viaLeagueCup = !!leagueCup && String(order[p - 1]) === leagueCup.winner;
    const viaCup = viaLeagueCup || (!!cup && String(order[p - 1]) === cup.winner && cup.via === "cup");
    const last = out[out.length - 1];
    if (last && last.key === k && last.position_end === p - 1 && !viaCup && !last.viaCup) {
      last.position_end = p;
      continue;
    }
    const name = viaCup ? `${c.full} – ${viaLeagueCup ? lcName : cupName} winners` : c.full;
    out.push({ key: k, viaCup, destination: name, destination_name: name, position_start: p, position_end: p, color: c.color });
  }
  return [...out.map(({ key, viaCup, ...d }) => d), ...other];
}

/** "the Premier League" / "La Liga" / "Serie A": a league name as it reads after "in". */
export const theLeague = (name) => {
  const n = String(name || "league");
  return /^(the |la |liga|serie|ligue|mls|j1|j\. ?league|k league|primera|saudi|copa |división|hnl|nb i|ekstraklasa|eliteserien|allsvenskan|veikkausliiga|brasileir|campeonato|torneo|major league)/i.test(n) ? n : `the ${n}`;
};

/** Domestic cup name for a country in this save (look-alike when unlicensed). */
export const nationCupName = (country, realNames = true) => (realNames === false ? fictionalCupName(country) : NATION_CUP_NAMES[country] || `${country} Cup`);

/**
 * How the manager's (or any) club got into next season's European field:
 * { key, name, full, via, pos, note } (null when it isn't in Europe).
 * via: "league" | "cup" (cup winners) | "cupPass" (the cup place passed down)
 *      | "eclPass" (the Conference League place passed down) | "fill"
 */
export function euroEntryOf(world, id) {
  const comps = world?.europe?.comps || {};
  const sid = String(id);
  for (const def of EURO_COMPS) {
    const c = comps[def.key];
    if (!c?.order?.some((x) => String(x) === sid)) continue;
    const e = c.entry?.[sid] || null;
    return { key: def.key, name: c.name, full: c.full, via: e?.via || "league", pos: e?.pos ?? null, note: e?.note || "" };
  }
  return null;
}

// Database leagues whose clubs fill the European fields in worlds that don't have those
// leagues (FC 26 careers, and FC 27 ones from before the game had them)
const FILL_LEAGUES = {
  63: "Greece", 319: "Czech Republic", 1: "Denmark", 41: "Norway", 56: "Sweden", 64: "Hungary", 66: "Poland", 80: "Austria",
  189: "Switzerland", 313: "Azerbaijan", 317: "Croatia", 318: "Cyprus", 322: "Finland", 330: "Romania", 332: "Ukraine", 65: "Republic of Ireland",
};

// Used when the database isn't available (older saves): [name, rating, colour, nationality]
const FALLBACK_CLUBS = [
  ["Olympiacos", 74, "#D2122E", "Greece"], ["Slavia Prague", 73, "#D2122E", "Czech Republic"], ["PAOK", 72.5, "#222222", "Greece"],
  ["AEK Athens", 72.5, "#E8C400", "Greece"], ["Sparta Prague", 71.5, "#8B1A1A", "Czech Republic"], ["Panathinaikos", 71.5, "#0B7A3B", "Greece"],
  ["Shakhtar Donetsk", 70.5, "#F47920", "Ukraine"], ["FC Midtjylland", 70.5, "#222222", "Denmark"], ["Ferencváros", 70.5, "#00843D", "Hungary"],
  ["Viktoria Plzeň", 70.5, "#003C7F", "Czech Republic"], ["Dynamo Kyiv", 70, "#1C4E9C", "Ukraine"], ["Red Star Belgrade", 70, "#D2122E", "Serbia"],
  ["FC Copenhagen", 70, "#0A2C66", "Denmark"], ["Dinamo Zagreb", 69.5, "#0047AB", "Croatia"], ["Bodø/Glimt", 69.5, "#E8C400", "Norway"],
  ["Young Boys", 69, "#E8C400", "Switzerland"], ["Qarabağ", 69, "#222222", "Azerbaijan"], ["Raków Częstochowa", 69, "#C8102E", "Poland"],
  ["FCSB", 69, "#D2122E", "Romania"], ["Red Bull Salzburg", 68.5, "#D7063D", "Austria"], ["Hajduk Split", 68.5, "#1E4BA0", "Croatia"],
  ["Ludogorets", 68.5, "#00843D", "Bulgaria"], ["Legia Warsaw", 68.5, "#00843D", "Poland"], ["Rosenborg", 68, "#222222", "Norway"],
  ["Malmö FF", 68, "#6CACE4", "Sweden"], ["FC Basel", 68, "#D2122E", "Switzerland"], ["Lech Poznań", 68, "#1E4BA0", "Poland"],
  ["Rapid Wien", 68, "#00843D", "Austria"], ["Maccabi Tel Aviv", 67.5, "#E8C400", "Israel"], ["Djurgården", 67.5, "#0047AB", "Sweden"],
  ["FC Lugano", 67.5, "#222222", "Switzerland"], ["LASK", 67.5, "#222222", "Austria"], ["Universitatea Craiova", 67.5, "#0047AB", "Romania"],
  ["CFR Cluj", 67.5, "#8B1A1A", "Romania"], ["AGF Aarhus", 67.5, "#FFFFFF", "Denmark"], ["Viking FK", 67.5, "#0047AB", "Norway"],
  ["Partizan", 67, "#222222", "Serbia"], ["Elfsborg", 67, "#E8C400", "Sweden"], ["Jagiellonia Białystok", 67, "#E8C400", "Poland"],
  ["Servette", 67, "#8B1A1A", "Switzerland"], ["Sturm Graz", 67, "#222222", "Austria"], ["Brøndby IF", 67, "#E8C400", "Denmark"],
  ["Hammarby", 66.5, "#00843D", "Sweden"], ["Molde FK", 66.5, "#0047AB", "Norway"], ["APOEL", 66.5, "#E8C400", "Cyprus"],
  ["Pafos FC", 66.5, "#1E4BA0", "Cyprus"], ["Slovan Bratislava", 66.5, "#6CACE4", "Slovakia"], ["Maccabi Haifa", 66, "#00843D", "Israel"],
  ["Celje", 65.5, "#E8C400", "Slovenia"], ["Kairat Almaty", 65.5, "#E8C400", "Kazakhstan"], ["Sheriff Tiraspol", 64.5, "#E8C400", "Moldova"],
  ["HJK Helsinki", 63.5, "#0047AB", "Finland"], ["Zrinjski Mostar", 63.5, "#D2122E", "Bosnia"], ["Shamrock Rovers", 63, "#00843D", "Republic of Ireland"],
  ["Shkëndija", 63, "#D2122E", "North Macedonia"], ["Noah", 63, "#222222", "Armenia"], ["Ballkani", 62.5, "#F47920", "Kosovo"],
  ["Víkingur Reykjavík", 62.5, "#D2122E", "Iceland"], ["Drita", 62, "#1E4BA0", "Kosovo"], ["Lincoln Red Imps", 61.5, "#D2122E", "Gibraltar"],
];

/** One of them by its id (eu_<n>), or null. */
export function fallbackClub(id) {
  const c = FALLBACK_CLUBS[Number((/^eu_(\d+)$/.exec(String(id)) || [])[1])];
  return c ? { name: c[0], color: c[2], short: shortOf(c[0]) } : null;
}

const shortOf = (name) => {
  const words = String(name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !/^(FC|CF|SK|BK|IF|FK|AC|AS|Club)$/i.test(w));
  return (words[0] || String(name)).slice(0, 3).toUpperCase();
};

/** The countries whose clubs come up through qualifying in reality. */
const SMALL_NATIONS = new Set(["Greece", "Czechia", "Norway", "Poland", "Denmark", "Austria", "Switzerland", "Croatia", "Ukraine", "Cyprus", "Sweden", "Hungary", "Romania", "Azerbaijan", "Ireland", "Finland"]);

/** Clubs available to fill the European fields (strongest first) + any new world.teams entries. */
function fillPool(world, dbTeams, realNames, tables = {}) {
  const added = {};
  // Countries this world has a league of: their clubs qualify through it…
  const played = new Set(Object.keys(world.leagues || {}).map((k) => world.meta?.[k]?.country));
  const inWorld = (country) => played.has({ "Czech Republic": "Czechia", "Republic of Ireland": "Ireland" }[country] || country);
  const have = Object.values(world.teams || {}).filter((t) => t.euroFill && !inWorld(t.nationality));
  // …and the smaller ones' next best clubs take the places nobody qualified for
  const next = [];
  for (const [k, ids] of Object.entries(tables)) {
    const country = world.meta?.[k]?.country;
    if (k === world.userLeague || !SMALL_NATIONS.has(country)) continue;
    ids.slice(0, 5).forEach((id) => world.teams?.[id] && next.push(world.teams[id]));
  }
  // Unlicensed names stay unique across the world
  const taken = new Set(Object.values(world.teams || {}).map((t) => t.name));
  if (have.length < 3 * EURO_FIELD && dbTeams?.length) {
    const byLeague = {};
    for (const r of dbTeams) {
      const lid = Number(r.league_id);
      if (FILL_LEAGUES[lid] && !inWorld(FILL_LEAGUES[lid])) (byLeague[lid] = byLeague[lid] || []).push(r);
    }
    for (const [lid, rows] of Object.entries(byLeague)) {
      rows
        .sort((a, b) => (b.avg_overall || 0) - (a.avg_overall || 0))
        .slice(0, 6)
        .forEach((r) => {
          const id = String(r.team_id);
          if (world.teams?.[id]) return;
          const real = r.display_name || r.team_name;
          const name = realNames ? real : uniqueTeamName(real, r.team_color, r.team_away_color, taken);
          added[id] = {
            id,
            name,
            short: realNames ? r.short_name || shortOf(real) : fakeShortName(name, r.short_name || shortOf(real)) || shortOf(name),
            color: r.team_color || "#3A6EA5",
            away: r.team_away_color || "#FFFFFF",
            logo: realNames ? r.team_logo_url || "" : "",
            rating: Math.round(((Number(r.avg_overall) || 64) + 1.5) * 10) / 10,
            dbId: Number(r.team_id),
            generated: false,
            nationality: FILL_LEAGUES[lid],
            euroFill: true,
          };
        });
    }
  }
  // (clubs of countries without a league here: always a few in a world that has the smaller nations' leagues)
  if (next.length || have.length + Object.keys(added).length < 60) {
    FALLBACK_CLUBS.forEach(([real, rating, color, nat], i) => {
      const id = `eu_${i}`;
      if (inWorld(nat)) return;
      if (world.teams?.[id] || added[id]) return;
      const name = realNames === false ? uniqueTeamName(real, color, null, taken) : real;
      added[id] = { id, name, short: realNames === false ? fakeShortName(name, shortOf(real)) : shortOf(name), color, away: "#FFFFFF", logo: "", rating, dbId: null, generated: true, nationality: nat, euroFill: true };
    });
  }
  const pool = [...have, ...next, ...Object.values(added)].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  return { pool, added };
}

/** Rounds of the league phase as [homeIdx, awayIdx] pairs: club i meets i±d for each offset d. */
const swissCache = new Map();
export function leaguePhaseRounds(n, md) {
  const k = `${n}|${md}`;
  if (swissCache.has(k)) return swissCache.get(k);
  const offsets = (md >= 8 ? [1, 2, 3, 5] : [1, 2, 3]).filter((d) => d < n / 2);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const rounds = [];
  offsets.forEach((d, oi) => {
    const g = gcd(d, n);
    const L = n / g;
    const halves = [[], []];
    for (let c = 0; c < g; c++) {
      let v = c;
      for (let s = 0; s < L; s++) {
        const nx = (v + d) % n;
        halves[s % 2].push(d % 2 === 1 ? [v, nx] : [nx, v]);
        v = nx;
      }
    }
    rounds[oi] = halves[0];
    rounds[offsets.length + oi] = halves[1];
  });
  swissCache.set(k, rounds);
  return rounds;
}

const emptyRow = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });

/**
 * League-phase draw: club order around the circle (see leaguePhaseRounds).
 * Position i takes a club from pot i % 4, and no club sits next to (meets) a
 * club from its own country. Seeded backtracking; plain pot order as a
 * last resort.
 */
export function drawLeaguePhase(ranked, nat, md, r) {
  const n = ranked.length;
  const P = 4;
  const per = Math.ceil(n / P);
  const pots = [0, 1, 2, 3].map((p) => ranked.slice(p * per, p * per + per));
  const offsets = (md >= 8 ? [1, 2, 3, 5] : [1, 2, 3]).filter((d) => d < n / 2);
  if (n % P === 0) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const shuffled = pots.map((pot) => seededShuffle(pot, r));
      const used = shuffled.map((pot) => pot.map(() => false));
      const order = new Array(n).fill(null);
      let steps = 0;
      const fits = (i, id) =>
        offsets.every((d) => {
          const a = order[(i - d + n) % n];
          const b = order[(i + d) % n];
          return (a == null || nat(a) !== nat(id)) && (b == null || nat(b) !== nat(id));
        });
      const place = (i) => {
        if (i === n) return true;
        if (++steps > 20000) return false;
        const p = i % P;
        const pot = shuffled[p];
        for (let k = 0; k < pot.length; k++) {
          if (used[p][k] || !fits(i, pot[k])) continue;
          used[p][k] = true;
          order[i] = pot[k];
          if (place(i + 1)) return true;
          used[p][k] = false;
          order[i] = null;
        }
        return false;
      };
      if (place(0)) return order;
    }
  }
  const order = [];
  for (let i = 0; i < per; i++) for (let p = 0; p < P; p++) if (pots[p][i] != null) order.push(pots[p][i]);
  return order;
}

export const leagueAt = (comp, i) => 0.08 + (0.5 - 0.08) * (i / Math.max(1, comp.md - 1));
export const EURO_KO = [
  { name: "Knockout play-offs", legs: [0.56, 0.6] },
  { name: "Round of 16", legs: [0.65, 0.69] },
  { name: "Quarter-finals", legs: [0.75, 0.79] },
  { name: "Semi-finals", legs: [0.85, 0.89] },
  { name: "Final", legs: [0.96] },
];

/**
 * Build this season's European competitions.
 * @param tables  { leagueKey: [club ids in finishing order] } for top divisions
 * @param destOf  (leagueKey, clubCount) => destinations for that table
 */
export function buildEurope(world, { tables = {}, destOf, dbTeams, realNames = true, cupWinners = {}, leagueCupWinners = {} } = {}) {
  const season = world.season || 1;
  const taken = new Set();
  const qualified = { UCL: [], UEL: [], UECL: [] };
  // League places only (no cup places): how many fillers each field would take
  const base = { UCL: 0, UEL: 0, UECL: 0 };
  // How each qualifier got in (season-review mail, UI): { id: { via, pos, note } }
  const entry = { UCL: {}, UEL: {}, UECL: {} };
  const ORD = (k) => `${k}${["th", "st", "nd", "rd"][(k % 100 > 10 && k % 100 < 14) || k % 10 > 3 ? 0 : k % 10]}`;
  for (const key of Object.keys(world.leagues || {})) {
    const meta = world.meta?.[key];
    if (!meta || meta.level !== 1) continue;
    const order = (tables[key] || []).map(String);
    if (!order.length) continue;
    const dest = (destOf ? destOf(key, order.length) : euroDestinations(meta.country)) || [];
    const winner = cupWinners?.[meta.country] != null ? String(cupWinners[meta.country]) : null;
    const { assign: plain } = applyCupPlace(dest, order, null);
    for (let p = 1; p < plain.length; p++) if (plain[p] && world.teams?.[order[p - 1]]) base[plain[p]]++;
    const lcWinner = leagueCupWinners?.[meta.country] != null ? String(leagueCupWinners[meta.country]) : null;
    const { assign, cup, leagueCup } = applyCupPlace(dest, order, winner && world.teams?.[winner] ? winner : null, lcWinner && world.teams?.[lcWinner] ? lcWinner : null);
    const lcLabel = realNames === false ? `${meta.country} League Cup` : LEAGUE_CUP_RULES[meta.country]?.name || "League Cup";
    const cupLabel = nationCupName(meta.country, realNames);
    const put = (k, id, info) => {
      if (!id || !world.teams?.[id] || taken.has(id)) return;
      qualified[k].push(id);
      taken.add(id);
      entry[k][id] = info;
    };
    // A cup winner from outside the table (a lower division) goes in first
    if (cup && !cup.pos) put("UEL", cup.winner, { via: "cup", pos: null, note: `${cupLabel} winners` });
    if (leagueCup && !leagueCup.pos) put("UECL", leagueCup.winner, { via: "cup", pos: null, note: `${lcLabel} winners` });
    for (let p = 1; p < assign.length; p++) {
      const k = assign[p];
      if (!k) continue;
      const id = order[p - 1];
      let info = { via: "league", pos: p, note: `${ORD(p)} in ${theLeague(meta.name)}` };
      if (cup && id === cup.winner && cup.via === "cup") info = { via: "cup", pos: p, note: `${cupLabel} winners` };
      else if (cup && id === cup.winner) info = { ...info, cupWinner: true, note: `${info.note}; also ${cupLabel} winners — their Europa League place passed down${cup.passTo ? ` to ${world.teams?.[cup.passTo]?.name || "the next club"}` : ""}` };
      else if (cup && id === cup.passTo) info = { via: "cupPass", pos: p, note: `${ORD(p)} in ${theLeague(meta.name)} — the ${cupLabel} winners' place passed down (${world.teams?.[cup.winner]?.name || "the winners"} already qualified through the league)` };
      else if (cup && id === cup.eclPassTo) info = { via: "eclPass", pos: p, note: `${ORD(p)} in ${theLeague(meta.name)} — a Conference League place passed down after the ${cupLabel}` };
      if (leagueCup && id === leagueCup.winner) info = { via: "cup", pos: p, note: `${lcLabel} winners` };
      put(k, id, info);
    }
  }
  const rating = (id) => world.teams?.[id]?.rating || 60;
  // Too many qualifiers drop down a competition; the rest of each field is filled
  ["UCL", "UEL"].forEach((k, i) => {
    if (qualified[k].length > EURO_FIELD) {
      const sorted = qualified[k].sort((a, b) => rating(b) - rating(a));
      qualified[k] = sorted.slice(0, EURO_FIELD);
      qualified[["UEL", "UECL"][i]].unshift(...sorted.slice(EURO_FIELD));
    }
  });
  qualified.UECL = qualified.UECL.slice(0, EURO_FIELD);
  const { pool, added } = fillPool(world, dbTeams, realNames, tables);
  const teams = { ...(world.teams || {}), ...added };
  const countryOf = {};
  for (const key of Object.keys(world.leagues || {})) {
    const ctry = world.meta?.[key]?.country;
    if (ctry) for (const id of world.leagues[key].teams || []) countryOf[String(id)] = ctry;
  }
  const nat = (id) => countryOf[id] || teams[id]?.nationality || `#${id}`;
  const free = pool.filter((t) => !taken.has(String(t.id)));
  let gen = 0;
  const comps = {};
  const isGen = (id) => !!teams[id]?.generated;
  for (const c of EURO_COMPS) {
    const ids = [...qualified[c.key]];
    // Each field takes the fillers it would have had with league places only;
    // a cup place (cup winners, or the place passed down) then takes the spot
    // of one of them — a generated club first, the weakest first — so the
    // field stays at 36 and the other competitions keep their own fillers
    const fillers = free.splice(0, Math.max(0, EURO_FIELD - Math.min(EURO_FIELD, base[c.key]))).map((t) => String(t.id));
    let extra = Math.max(0, ids.length + fillers.length - EURO_FIELD);
    while (extra-- > 0 && fillers.length) {
      let drop = -1;
      fillers.forEach((id, i) => {
        if (drop < 0) return void (drop = i);
        const d = fillers[drop];
        if (isGen(id) !== isGen(d) ? isGen(id) : (teams[id]?.rating || 0) <= (teams[d]?.rating || 0)) drop = i;
      });
      fillers.splice(drop, 1);
    }
    ids.push(...fillers.slice(0, Math.max(0, EURO_FIELD - ids.length)));
    while (ids.length < EURO_FIELD) {
      const next = free.shift();
      if (next) {
        ids.push(String(next.id));
        continue;
      }
      const id = `eu_x${gen}`;
      teams[id] = teams[id] || { id, name: `European XI ${gen + 1}`, short: `E${gen + 1}`, color: "#3A6EA5", away: "#FFFFFF", logo: "", rating: 60, dbId: null, generated: true, nationality: "", euroFill: true };
      gen++;
      ids.push(id);
    }
    // Four pots by strength; the circle order interleaves them so everyone
    // meets every pot, and no two clubs from the same country are drawn together
    const r = seeded(hashStr(`${season}|${c.key}|draw`));
    const ranked = [...ids].sort((a, b) => (teams[b]?.rating || 0) - (teams[a]?.rating || 0));
    const order = drawLeaguePhase(ranked, nat, c.md, r);
    comps[c.key] = {
      key: c.key,
      name: euroCompName(c, realNames),
      full: euroCompName(c, realNames, true),
      color: c.color,
      season,
      md: c.md,
      order,
      qualified: qualified[c.key].length,
      entry: Object.fromEntries(Object.entries(entry[c.key]).filter(([id]) => qualified[c.key].includes(id))),
      played: 0,
      table: Object.fromEntries(order.map((id) => [id, emptyRow()])),
      last: [],
      ko: [],
      winner: null,
    };
  }
  return { europe: { season, comps }, teams };
}

export function euroTable(comp, teams = {}) {
  return (comp?.order || [])
    .map((id) => ({ id, ...(comp.table[id] || emptyRow()) }))
    .sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || (teams[b.id]?.rating || 0) - (teams[a.id]?.rating || 0) || String(a.id).localeCompare(String(b.id)));
}

function record(table, id, gf, ga) {
  const row = { ...(table[id] || emptyRow()) };
  row.p++;
  row.gf += gf;
  row.ga += ga;
  if (gf > ga) {
    row.w++;
    row.pts += 3;
  } else if (gf === ga) {
    row.d++;
    row.pts += 1;
  } else row.l++;
  table[id] = row;
}

/**
 * Play the next league-phase matchday. `override` holds real results
 * ({ "homeId|awayId": [hg, ag] }) — the manager's own matches.
 */
export function playMatchday(comp, teams, override = {}) {
  const i = comp.played;
  const pairs = leaguePhaseRounds(comp.order.length, comp.md)[i] || [];
  const table = { ...comp.table };
  const last = pairs.map(([hi, ai], j) => {
    const h = comp.order[hi];
    const a = comp.order[ai];
    const r = seeded(hashStr(`${comp.season}|${comp.key}|md${i}|${j}`));
    const [hg, ag] = override[`${h}|${a}`] || simulateScore(teams[h]?.rating, teams[a]?.rating, r);
    record(table, h, hg, ag);
    record(table, a, ag, hg);
    return [h, a, hg, ag];
  });
  // Every matchday's results kept (cupSim.js plays the scorers out from them)
  return { ...comp, table, last, results: [...(comp.results || []), last], played: i + 1 };
}

/** Tie: `a` is the better-placed club (home in the second leg), `b` hosts the first leg. */
const newTie = (a, b) => ({ a, b, g: [], p: null, w: null });

/**
 * Play leg `legIdx` of every tie in a knockout stage. `override` holds the
 * manager's real result: { "aId|bId": { g: [goalsA, goalsB], p: [pensA, pensB] | null, aet } }.
 */
export function playLeg(comp, stage, si, legIdx, teams, override = {}) {
  const ties = stage.ties.map((t, ti) => {
    if (t.g.length > legIdx) return t;
    const r = seeded(hashStr(`${comp.season}|${comp.key}|ko${si}|${legIdx}|${ti}`));
    const ra = teams[t.a]?.rating;
    const rb = teams[t.b]?.rating;
    const real = override[`${t.a}|${t.b}`];
    let ga;
    let gb;
    if (real) [ga, gb] = real.g;
    else if (stage.legs.length === 1) [ga, gb] = simulateScore(ra, rb, r, true);
    else if (legIdx === 0) [gb, ga] = simulateScore(rb, ra, r);
    else [ga, gb] = simulateScore(ra, rb, r);
    const g = [...t.g, [ga, gb]];
    if (g.length < stage.legs.length) return { ...t, g };
    let aggA = g.reduce((s, x) => s + x[0], 0);
    let aggB = g.reduce((s, x) => s + x[1], 0);
    let p = null;
    let x = !!real?.aet;
    if (aggA === aggB) {
      if (real?.p) p = real.p;
      else {
        // Extra time counts in the last leg's score
        const s = settleLevel(ra, rb, r, { extra: true, neutral: stage.legs.length === 1 });
        x = true;
        p = s.p;
        g[g.length - 1] = [ga + s.x[0], gb + s.x[1]];
        aggA += s.x[0];
        aggB += s.x[1];
      }
    }
    const w = aggA > aggB || (p && p[0] > p[1]) ? t.a : t.b;
    return { ...t, g, p, w, ...(x ? { x } : {}) };
  });
  return { ...stage, ties, done: ties.every((t) => t.w) };
}

const BRACKET = [0, 7, 3, 4, 1, 6, 2, 5];

export function nextStage(comp, si, teams) {
  const def = EURO_KO[si];
  const stage = { name: def.name, legs: def.legs, ties: [], done: false };
  const table = euroTable(comp, teams).map((r) => r.id);
  const pos = (id) => table.indexOf(id);
  const pair = (x, y) => (pos(x) <= pos(y) ? newTie(x, y) : newTie(y, x));
  if (si === 0) {
    for (let k = 0; k < 8; k++) stage.ties.push(newTie(table[8 + k], table[23 - k]));
  } else if (si === 1) {
    const po = comp.ko[0];
    stage.ties = BRACKET.map((i) => newTie(table[i], po.ties[7 - i].w));
  } else {
    const prev = comp.ko[si - 1];
    for (let k = 0; k + 1 < prev.ties.length; k += 2) stage.ties.push(pair(prev.ties[k].w, prev.ties[k + 1].w));
  }
  return stage;
}

/** Play everything scheduled up to `frac` (0–1) of the season. */
export function advanceEuropeComp(comp, teams, frac) {
  // The manager's competition is driven by his fixtures (europeFlow.js) while he's in it
  if (comp.userId && !comp.userOut && frac < 1) return comp;
  let c = comp;
  while (c.played < c.md && frac >= leagueAt(c, c.played)) c = playMatchday(c, teams);
  if (c.played < c.md) return c;
  for (let si = 0; si < EURO_KO.length; si++) {
    if (!c.ko[si]) {
      if (si > 0 && !c.ko[si - 1]?.done) break;
      if (frac < EURO_KO[si].legs[0]) break;
      c = { ...c, ko: [...c.ko, nextStage(c, si, teams)] };
    }
    let stage = c.ko[si];
    stage.legs.forEach((at, li) => {
      if (frac >= at && stage.ties.some((t) => t.g.length <= li && !t.w)) stage = playLeg(c, stage, si, li, teams);
    });
    if (stage !== c.ko[si]) c = { ...c, ko: c.ko.map((s, i) => (i === si ? stage : s)) };
    if (!stage.done) break;
    if (si === EURO_KO.length - 1 && c.winner !== (stage.ties[0]?.w || null)) c = { ...c, winner: stage.ties[0]?.w || null };
  }
  return c;
}

export function advanceEurope(europe, teams, frac) {
  if (!europe) return europe;
  let changed = false;
  const comps = {};
  for (const [k, comp] of Object.entries(europe.comps || {})) {
    comps[k] = advanceEuropeComp(comp, teams, frac);
    if (comps[k] !== comp) changed = true;
  }
  return changed ? { ...europe, comps } : europe;
}

/** Where a club stands in a European competition (for the UI). */
export function euroStatus(comp, id) {
  if (!comp || !comp.order.includes(id)) return null;
  if (comp.winner === id) return "Winners";
  for (let i = comp.ko.length - 1; i >= 0; i--) {
    const t = comp.ko[i].ties.find((x) => x.a === id || x.b === id);
    if (t) return t.w && t.w !== id ? `Out — ${comp.ko[i].name}` : comp.ko[i].name;
  }
  if (comp.played >= comp.md) {
    const pos = euroTable(comp).findIndex((r) => r.id === id) + 1;
    return pos > 24 ? "Out — league phase" : pos <= 8 ? "Round of 16" : "Knockout play-offs";
  }
  return "League phase";
}

// ── Nations cups ─────────────────────────────────────────────────────────────
export const NATION_CUP_NAMES = {
  England: "FA Cup", Spain: "Copa del Rey", Germany: "DFB-Pokal", France: "Coupe de France", Italy: "Coppa Italia",
  Netherlands: "KNVB Cup", Portugal: "Taça de Portugal", Belgium: "Belgian Cup", Turkey: "Turkish Cup", Scotland: "Scottish Cup",
  USA: "U.S. Open Cup", Brazil: "Copa do Brasil", Argentina: "Copa Argentina", Japan: "Emperor's Cup", "Saudi Arabia": "King's Cup", "South Korea": "Korea Cup",
  Greece: "Greek Cup", Czechia: "Czech Cup", Denmark: "DBU Pokalen", Norway: "Norwegian Cup", Austria: "ÖFB-Cup", Switzerland: "Swiss Cup",
  Poland: "Polish Cup", Sweden: "Svenska Cupen", Croatia: "Croatian Cup", Ukraine: "Ukrainian Cup", Cyprus: "Cypriot Cup", Hungary: "Magyar Kupa",
  Romania: "Cupa României", Azerbaijan: "Azerbaijan Cup", Finland: "Suomen Cup", Ireland: "FAI Cup", Mexico: "Copa MX", Colombia: "Copa Colombia",
  Chile: "Copa Chile", Uruguay: "Copa Uruguay", Paraguay: "Copa Paraguay", Ecuador: "Copa Ecuador", Peru: "Copa de la Liga", Bolivia: "Copa Bolivia",
  Venezuela: "Copa Venezuela", China: "Chinese FA Cup", Australia: "Australia Cup", UAE: "UAE President's Cup", India: "Indian Super Cup",
};

export { cupRoundName };

/** Knock-out cups for every world nation except `skipCountry` (the manager's own). */
export function buildNationsCups(world, skipCountry) {
  const season = world.season || 1;
  const list = {};
  for (const c of WORLD_COUNTRIES) {
    if (c.country === skipCountry) continue;
    // Every division of the nation enters, the way its cup is played (cupRules.js):
    // the lower divisions play the first round, the bigger clubs come in later
    const level = {};
    c.tiers.forEach((t, li) => (world.leagues?.[t.key]?.teams || []).forEach((id) => {
      // (second teams aren't allowed in the cups)
      if (world.teams?.[id]?.custom || !isSecondTeam(id, activeEdition())) level[String(id)] = level[String(id)] ?? li + 1;
    }));
    const ids = Object.keys(level);
    if (ids.length < 4) continue;
    const r = seeded(hashStr(`${season}|${c.country}|cup`));
    const rule = CUP_RULES[c.country] || {};
    const plan = planCup(
      rule,
      ids.map((id) => ({ id, level: level[id], rating: world.teams[id]?.rating || 0 })),
      {
        euro: new Set(Object.values(world.europe?.comps || {}).flatMap((x) => (x.order || []).map(String))),
        superCup: new Set((world.superCups?.list?.[c.country]?.seeds || []).map(String)),
      },
    );
    const n = plan.clubs.length;
    const byes = plan.byes;
    const drawn = seededShuffle(plan.first, r);
    const first = [];
    for (let k = 0; k + 1 < drawn.length; k += 2) {
      const [h, a] = cupHome(rule, drawn[k], drawn[k + 1], (id) => level[id]);
      first.push({ h, a });
    }
    const rounds = plan.rounds.map((p, i) => ({ name: p.name, ...(p.legs === 2 ? { legs: 2 } : {}), ...(p.neutral ? { neutral: true } : {}), ...(p.extra ? { extra: true } : {}), ties: i ? [] : first }));
    list[c.country] = {
      country: c.country,
      flag: c.flag,
      name: world.realNames === false ? fictionalCupName(c.country) : NATION_CUP_NAMES[c.country] || `${c.country} Cup`,
      season,
      entrants: n,
      // Round-two draw: seeded clubs and "#k" = winner of first-round tie k
      slots: byes.length ? seededShuffle([...byes, ...first.map((_, k) => `#${k}`)], r) : null,
      // The bigger clubs, who come in at a later round
      ...(plan.late ? { late: plan.late } : {}),
      // The smaller club is at home: who plays in a lower division
      ...(rule.lowerHome ? { low: Object.fromEntries(plan.clubs.filter((x) => x.level > 1).map((x) => [x.id, x.level])) } : {}),
      rounds,
      winner: null,
    };
  }
  return { season, list };
}

export const cupAt = (i, R) => (R <= 1 ? 0.9 : 0.12 + (0.92 - 0.12) * (i / (R - 1)));

function playCupRound(cup, ri, teams) {
  const round = cup.rounds[ri];
  const ties = round.ties.map((t, k) => {
    if (t.w) return t;
    const r = seeded(hashStr(`${cup.season}|${cup.country}|r${ri}|${k}`));
    const neutral = round.neutral ?? ri === cup.rounds.length - 1;
    if (round.legs === 2) {
      // Two legs: `g` holds each one's score from h's side (h at home first), hg / ag the aggregate
      const g = [...(t.g || [])];
      while (g.length < 2) {
        const x = g.length ? simulateScore(teams[t.a]?.rating, teams[t.h]?.rating, r).reverse() : simulateScore(teams[t.h]?.rating, teams[t.a]?.rating, r);
        g.push(x);
      }
      let hg = g[0][0] + g[1][0];
      let ag = g[0][1] + g[1][1];
      const { x, p } = hg === ag ? settleLevel(teams[t.h]?.rating, teams[t.a]?.rating, r, { extra: round.extra }) : { x: null, p: null };
      if (x) {
        g[1] = [g[1][0] + x[0], g[1][1] + x[1]];
        hg += x[0];
        ag += x[1];
      }
      return { ...t, g, hg, ag, p, ...(x ? { x: true } : {}), w: hg > ag || (p && p[0] > p[1]) ? t.h : t.a };
    }
    let [hg, ag] = simulateScore(teams[t.h]?.rating, teams[t.a]?.rating, r, neutral);
    const { x, p } = hg === ag ? settleLevel(teams[t.h]?.rating, teams[t.a]?.rating, r, { extra: round.extra, neutral }) : { x: null, p: null };
    if (x) {
      hg += x[0];
      ag += x[1];
    }
    return { ...t, hg, ag, p, ...(x ? { x: true } : {}), w: hg > ag || (p && p[0] > p[1]) ? t.h : t.a };
  });
  return { ...cup, rounds: cup.rounds.map((x, i) => (i === ri ? { ...x, ties, done: true } : x)) };
}

function drawCupRound(cup, ri) {
  const prev = cup.rounds[ri - 1];
  return { ...cup, rounds: cup.rounds.map((x, i) => (i === ri ? { ...x, ties: cupRoundPairs(cup, ri, prev).map(([h, a]) => ({ h, a })) } : x)) };
}

/** Who meets in round `ri` once the one before (`prev`) is played: [[home, away], …]. */
export function cupRoundPairs(cup, ri, prev) {
  let entrants;
  if (ri === 1 && cup.slots) entrants = cup.slots.map((s) => (String(s).startsWith("#") ? prev.ties[Number(String(s).slice(1))]?.w : s));
  else entrants = prev.ties.map((t) => t.w);
  // The bigger clubs come in
  if (cup.late?.at === ri) entrants = seededShuffle([...entrants, ...cup.late.ids], seeded(hashStr(`${cup.season}|${cup.country}|late`)));
  const out = [];
  for (let k = 0; k + 1 < entrants.length; k += 2) out.push(cupHome(CUP_RULES[cup.country], entrants[k], entrants[k + 1], (id) => cup.low?.[id] || 1));
  return out;
}

export function advanceNationsCup(cup, teams, frac) {
  let c = cup;
  const R = c.rounds.length;
  for (let ri = 0; ri < R; ri++) {
    if (c.rounds[ri].done) continue;
    if (frac < cupAt(ri, R)) break;
    if (!c.rounds[ri].ties.length && ri > 0) c = drawCupRound(c, ri);
    c = playCupRound(c, ri, teams);
    if (ri === R - 1) c = { ...c, winner: c.rounds[ri].ties[0]?.w || null };
  }
  return c;
}

export function advanceNationsCups(cups, teams, frac) {
  if (!cups) return cups;
  let changed = false;
  const list = {};
  for (const [k, cup] of Object.entries(cups.list || {})) {
    list[k] = advanceNationsCup(cup, teams, frac);
    if (list[k] !== cup) changed = true;
  }
  return changed ? { ...cups, list } : cups;
}

// ── Bracket data for the UI ──────────────────────────────────────────────────
/**
 * Rounds for <BracketView>: [{ name, ties: [{ top, bottom, note }] }] where a
 * side is { id, score, win }. Unknown sides (not drawn yet) have id null.
 */
export function euroBracketRounds(comp) {
  if (!comp) return [];
  const rounds = comp.ko.map((s) => ({
    name: s.name,
    ties: s.ties.map((t) => {
      const sum = (i) => (t.g.length ? t.g.reduce((x, l) => x + l[i], 0) : null);
      const legs = t.g.length === 2 ? `${t.g[0][1]}-${t.g[0][0]}, ${t.g[1][0]}-${t.g[1][1]}` : "";
      return {
        top: { id: t.a, score: sum(0), win: t.w === t.a },
        bottom: { id: t.b, score: sum(1), win: t.w === t.b },
        note: [s.legs.length === 2 && t.g.length ? `${t.g.length === 1 ? "1st leg" : "Agg"}${legs ? ` (${legs})` : ""}` : "", t.p ? `${t.p[0]}-${t.p[1]} pens` : t.x ? "a.e.t." : ""].filter(Boolean).join(" · "),
      };
    }),
  }));
  // Placeholders for stages still to come
  const sizes = [8, 8, 4, 2, 1];
  for (let si = comp.ko.length; si < EURO_KO.length; si++) {
    rounds.push({ name: EURO_KO[si].name, ties: Array.from({ length: sizes[si] }, () => ({ top: { id: null }, bottom: { id: null }, note: "" })) });
  }
  return rounds;
}

export function nationsCupBracketRounds(cup) {
  if (!cup) return [];
  return cup.rounds.map((r, ri) => {
    let ties = r.ties;
    if (!ties.length) ties = Array.from({ length: Math.max(1, 2 ** (cup.rounds.length - 1 - ri)) }, () => ({ h: null, a: null }));
    return {
      name: r.name,
      ties: ties.map((t) => ({
        top: { id: t.h, score: t.w ? t.hg : null, win: !!t.w && t.w === t.h },
        bottom: { id: t.a, score: t.w ? t.ag : null, win: !!t.w && t.w === t.a },
        note: [t.w && t.g ? `Agg (${t.g[0][0]}-${t.g[0][1]}, ${t.g[1][0]}-${t.g[1][1]})` : "", t.p ? `${t.p[0]}-${t.p[1]} pens` : t.x ? "a.e.t." : ""].filter(Boolean).join(" · "),
      })),
    };
  });
}

/**
 * The knockout bracket as it would be drawn from the current league-phase
 * table (before any knockout tie exists): 9th–24th in the play-offs (9 v 24,
 * 10 v 23, …), the top eight waiting in the Round of 16. Sides carry
 * `projected: true` so the UI can label them.
 */
export function euroProjectedRounds(comp, teams = {}) {
  if (!comp) return [];
  if (comp.ko?.length) return euroBracketRounds(comp);
  const table = euroTable(comp, teams).map((r) => r.id);
  const started = (comp.played || 0) > 0;
  const side = (id) => ({ id: started ? id ?? null : null, score: null, win: false, projected: true });
  const blank = { top: { id: null }, bottom: { id: null }, note: "" };
  const po = Array.from({ length: 8 }, (_, k) => ({ top: side(table[8 + k]), bottom: side(table[23 - k]), note: started ? `${9 + k} v ${24 - k}` : "" }));
  // Round of 16: seeds 1–8 against the play-off winners in the bracket order
  const r16 = BRACKET.map((i) => ({ top: side(table[i]), bottom: { id: null }, note: started ? `${i + 1} v ${16 - i}/${17 + i} winner` : "" }));
  const sizes = [8, 8, 4, 2, 1];
  return EURO_KO.map((s, si) => ({
    name: s.name,
    ties: si === 0 ? po : si === 1 ? r16 : Array.from({ length: sizes[si] }, () => blank),
  }));
}

// ── Competition player stats ─────────────────────────────────────────────────
/**
 * Leaderboards for one competition, built from the stored matches of that
 * competition (every match keeps its own events: goals, assists, match
 * ratings). Only matches with player data count — the manager's own games and
 * the fully simulated domestic ties; clubs simulated on ratings alone add none.
 *
 * @param matches   state.matches filtered to the competition (played only is fine)
 * @param teamOf    (id) => team object with players (state lookup) or null
 * @returns { scorers, assists, ratings, cleanSheets, matches } each a sorted
 *          list of { id, name, teamId, goals, assists, apps, rating, cleanSheets }
 */
export function competitionPlayerStats(matches, teamOf) {
  const rows = new Map();
  const teamCache = new Map();
  const team = (id) => {
    const k = String(id);
    if (!teamCache.has(k)) teamCache.set(k, teamOf ? teamOf(id) : null);
    return teamCache.get(k);
  };
  const playerOf = (teamId, pid) => (team(teamId)?.players || []).find((p) => String(p.id) === String(pid)) || null;
  const row = (pid, name, teamId) => {
    const k = String(pid ?? `${teamId}|${name}`);
    if (!rows.has(k)) {
      const p = pid != null ? playerOf(teamId, pid) : null;
      rows.set(k, { id: pid ?? k, name: p?.name || name || "Unknown", teamId, position: p?.position || null, player: p, goals: 0, assists: 0, apps: 0, ratingSum: 0, ratingN: 0, cleanSheets: 0 });
    }
    const r = rows.get(k);
    if (r.teamId == null && teamId != null) r.teamId = teamId;
    return r;
  };
  let counted = 0;
  for (const m of matches || []) {
    if (!m?.played) continue;
    const evs = m.events || [];
    const hasPlayerData = evs.some((e) => e.playerId != null || e.type === "match_rating");
    if (!hasPlayerData) continue;
    counted++;
    const sideOf = (e) => e.team ?? e.teamId;
    const appeared = new Set();
    for (const e of evs) {
      if (e.type === "goal" && !e.ownGoal && (e.playerId != null || e.player)) row(e.playerId, e.player, sideOf(e)).goals++;
      if (e.type === "goal" && (e.assistId != null || e.assist)) row(e.assistId, e.assist, sideOf(e)).assists++;
      if (e.type === "match_rating" && e.playerId != null && Number.isFinite(e.rating)) {
        const r = row(e.playerId, e.player, sideOf(e));
        r.ratingSum += e.rating;
        r.ratingN++;
        appeared.add(String(e.playerId));
      }
    }
    appeared.forEach((pid) => rows.get(pid) && rows.get(pid).apps++);
    // Clean sheets: the keeper who played for a side that conceded nothing
    [
      [m.homeTeam, m.awayScore],
      [m.awayTeam, m.homeScore],
    ].forEach(([tid, conceded]) => {
      if (conceded !== 0) return;
      const starters = m.lineups?.[tid]?.starters || m.lineups?.[String(tid)]?.starters;
      const t = team(tid);
      let gk = null;
      if (starters && t?.players) gk = t.players.find((p) => starters.includes(p.id) && p.position === "GK");
      if (!gk) {
        const rated = evs.filter((e) => e.type === "match_rating" && String(sideOf(e)) === String(tid)).map((e) => playerOf(tid, e.playerId));
        gk = rated.find((p) => p?.position === "GK") || null;
      }
      if (gk) row(gk.id, gk.name, tid).cleanSheets++;
    });
  }
  const list = [...rows.values()].map((r) => ({ ...r, rating: r.ratingN ? r.ratingSum / r.ratingN : 0, apps: Math.max(r.apps, r.ratingN) }));
  const by = (k, min = 1) => list.filter((r) => r[k] >= min).sort((a, b) => b[k] - a[k] || b.rating - a.rating || a.apps - b.apps);
  const maxApps = Math.max(0, ...list.map((r) => r.apps));
  const minApps = Math.max(1, Math.ceil(maxApps * 0.4));
  return {
    matches: counted,
    minApps,
    scorers: by("goals"),
    assists: by("assists"),
    ratings: list.filter((r) => r.ratingN && r.apps >= minApps).sort((a, b) => b.rating - a.rating),
    cleanSheets: by("cleanSheets"),
  };
}
