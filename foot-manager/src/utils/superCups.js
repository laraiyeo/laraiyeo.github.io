/**
 * superCups.js — the curtain-raisers between last season's winners: every
 * country's super cup (Community Shield, Supercopa, Supercoppa, DFL-Supercup,
 * Trophée des Champions, Johan Cruijff Schaal, Supertaça, …) and the UEFA
 * Super Cup (Champions League winners v Europa League winners).
 *
 * Built at the start of every season (world.withCompetitions) from the last
 * season's results kept in world.history[0]: league champions and the top of
 * each top flight (`top`), domestic cup winners and runners-up (`cups`,
 * `cupRunnersUp`) and the European winners (`europe`). A new career's first
 * season has no last season, so its entrants are seeded from club strength.
 *
 * Formats follow the real competitions as far as the game's week model allows:
 *  • one-off curtain-raisers the weekend (or midweek) before the first league
 *    round — league champions v cup winners; a club that won both meets the
 *    league runners-up (Portugal: the cup runners-up);
 *  • four-club "final fours" (Spain, Italy, Turkey mid-season, Saudi Arabia
 *    pre-season): league champions, cup winners, league runners-up and cup
 *    runners-up — a club already in is replaced by the best-placed league
 *    club not yet in — with semi-finals 1 v 4 and 2 v 3, then a final;
 *  • France's Trophée des Champions is a one-off in mid-season (January).
 * Every tie is a single match at a neutral ground; a draw goes to penalties.
 *
 * world.superCups = { season, list: { [country | "UEFA"]: cup } } where cup =
 *   { key, country, name, format: "single"|"four", timing: "pre"|"mid", season,
 *     seeds: [ids], reasons: { id: "Premier League champions" }, seeded,
 *     draw: { pairs: [[h, a], [h, a]] } (four-club cups: the semi-final
 *       pairings, so a draw ceremony can replay them),
 *     semis: [tie, tie] | null, final: tie | null, at: { semis, final } (season
 *     fraction they're played at), winner, runnerUp, user (manager's run,
 *     superCupFlow.js) }
 *   tie = { h, a, hg, ag, p: [pensH, pensA] | null, w }
 *
 * Pure and deterministic (seeded per season). The manager's own super cup is
 * played through the match flow (superCupFlow.js); the rest are simulated on
 * club ratings as the season advances.
 */
import { WORLD_COUNTRIES, countryAdjective } from "../data/worldLeagues";
import { seeded, simulateScore, simulatePens } from "./sim";
import { hashStr } from "./fictional";
import { EURO_COMPS, EURO_SLOTS, euroCompName, nationCupName, theLeague } from "./competitions";

/** Real formats. day/kickoff: the pre-season date in week 1 (days from the first league Saturday). */
export const SUPER_CUP_DEFS = {
  England: { name: "FA Community Shield", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 900 },
  Spain: { name: "Supercopa de España", format: "four", timing: "mid" },
  Italy: { name: "Supercoppa Italiana", format: "four", timing: "mid" },
  Germany: { name: "DFL-Supercup", format: "single", timing: "pre", double: "league2", day: -7, kickoff: 1230 },
  France: { name: "Trophée des Champions", format: "single", timing: "mid", double: "league2" },
  Netherlands: { name: "Johan Cruijff Schaal", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1080 },
  Portugal: { name: "Supertaça Cândido de Oliveira", format: "single", timing: "pre", double: "cup2", day: -7, kickoff: 1245 },
  Turkey: { name: "Turkish Super Cup", format: "four", timing: "mid" },
  Brazil: { name: "Supercopa do Brasil", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 960 },
  Argentina: { name: "Supercopa Argentina", format: "single", timing: "pre", double: "league2", day: -3, kickoff: 1290 },
  Japan: { name: "Japanese Super Cup", format: "single", timing: "pre", double: "league2", day: -7, kickoff: 815 },
  "Saudi Arabia": { name: "Saudi Super Cup", format: "four", timing: "pre" },
  Norway: { name: "Mesterfinalen", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1080 },
  Poland: { name: "Polish Super Cup", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1080 },
  Romania: { name: "Supercupa României", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1230 },
  Cyprus: { name: "Cypriot Super Cup", format: "single", timing: "pre", double: "cup2", day: -6, kickoff: 1200 },
  Greece: { name: "Greek Super Cup", format: "single", timing: "mid", double: "league2" },
  Ireland: { name: "President of Ireland's Cup", format: "single", timing: "pre", double: "league2", day: -7, kickoff: 1080 },
  China: { name: "Chinese FA Super Cup", format: "single", timing: "pre", double: "cup2", day: -6, kickoff: 1170 },
  UAE: { name: "UAE Super Cup", format: "single", timing: "mid", double: "league2" },
  Mexico: { name: "Supercopa MX", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1200 },
  Colombia: { name: "Superliga Colombiana", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1200 },
  Chile: { name: "Supercopa de Chile", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1110 },
  Uruguay: { name: "Supercopa Uruguaya", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1200 },
  Paraguay: { name: "Supercopa Paraguay", format: "single", timing: "pre", double: "cup2", day: -6, kickoff: 1200 },
  Ecuador: { name: "Supercopa Ecuador", format: "single", timing: "pre", double: "league2", day: -6, kickoff: 1200 },
};
/** Champions League winners v Europa League winners, the Wednesday before the season. */
export const UEFA_SUPER_CUP = { key: "UEFA", name: "UEFA Super Cup", fake: "European Super Cup", format: "single", timing: "pre", day: -3, kickoff: 1200 };

/** Pre-season four-club cups: semi-finals Wed/Thu of the week before, final on the Sunday. */
export const PRE_SEMI_DAYS = [-10, -9];
export const PRE_SEMI_KICKOFF = 1230;
/** Mid-season (January) cups for simulated clubs: share of the season. */
export const MID_AT = { semis: 0.55, final: 0.58 };

export const superCupDef = (key) => (key === "UEFA" ? UEFA_SUPER_CUP : SUPER_CUP_DEFS[key] || null);

/** Display name for this save (look-alike names when unlicensed). */
export function superCupName(key, realNames = true) {
  const def = superCupDef(key);
  if (!def) return "Super Cup";
  if (realNames !== false) return def.name;
  return key === "UEFA" ? UEFA_SUPER_CUP.fake : `${countryAdjective(key)} Super Cup`;
}

/** One-line description of the format for the UI. */
export function superCupFormatText(cup) {
  if (!cup) return "";
  if (cup.key === "UEFA") return "Champions League winners v Europa League winners · one match, neutral ground";
  const when = cup.timing === "pre" ? "before the season" : "mid-season";
  if (cup.format === "four") return `League champions & runners-up, cup winners & runners-up · semi-finals and a final ${when}`;
  return `League champions v cup winners · one match ${when}`;
}

const ORD = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const topFlightKey = (country) => WORLD_COUNTRIES.find((c) => c.country === country)?.tiers?.[0]?.key || null;
const rating = (world, id) => world.teams?.[id]?.rating || 60;

/** Last season's record (world.history[0]) when it really is the season before. */
function lastSeason(world) {
  const h = world.history?.[0];
  return h && Number(h.season) === Number(world.season || 1) - 1 ? h : null;
}

/** Winner and runner-up of a simulated nations cup (competitions.buildNationsCups). */
export function cupFinalists(cup) {
  const fin = cup?.rounds?.[cup.rounds.length - 1]?.ties?.[0];
  if (!cup?.winner || !fin) return { winner: cup?.winner || null, runnerUp: null };
  const w = String(cup.winner);
  return { winner: w, runnerUp: String(fin.h) === w ? String(fin.a) : String(fin.h) };
}

/** "Season 3: Arsenal 2-1 Chelsea" style score of a played tie, winner first. */
export function tieScore(t, winnerFirst = true) {
  if (!t || t.hg == null) return "";
  const flip = winnerFirst && t.w != null && String(t.w) === String(t.a);
  const a = flip ? t.ag : t.hg;
  const b = flip ? t.hg : t.ag;
  const p = t.p ? ` (${flip ? t.p[1] : t.p[0]}-${flip ? t.p[0] : t.p[1]} pens)` : "";
  return `${a}-${b}${p}`;
}

/**
 * Entrants of a country's super cup, in seed order, with the reason each
 * club is there. null when the country has none (or too few clubs).
 */
export function superCupEntrants(world, country) {
  const def = SUPER_CUP_DEFS[country];
  const key = topFlightKey(country);
  if (!def || !key || !world.leagues?.[key]) return null;
  const realNames = world.realNames !== false;
  const leagueName = world.meta?.[key]?.name || "league";
  const cupName = nationCupName(country, realNames);
  const last = lastSeason(world);
  const known = (id) => id != null && !!world.teams?.[String(id)];
  // Last season's top flight in finishing order (as far as it was kept)
  let order = [];
  let seededCup = null;
  if (last?.champions?.[key] != null) {
    order = (last.top?.[key] || [last.champions[key]]).map(String).filter(known);
  }
  const seededRun = !order.length;
  const ranked = [...(world.leagues[key].teams || [])].map(String).sort((a, b) => rating(world, b) - rating(world, a) || a.localeCompare(b));
  // Fallback order: what was kept, then the current top flight by strength
  const fullOrder = [...order, ...ranked.filter((id) => !order.includes(id))];
  let cupW = last?.cups?.[country] != null ? String(last.cups[country]) : null;
  let cupR = last?.cupRunnersUp?.[country] != null ? String(last.cupRunnersUp[country]) : null;
  if (!known(cupW)) cupW = null;
  if (!known(cupR)) cupR = null;
  if (seededRun) {
    // A new career: no last season. Seeds from club strength (a seeded "cup
    // winner" among the next best clubs so the field isn't just the top 2/4)
    const r = seeded(hashStr(`${world.season || 1}|${country}|supercup-seeds`));
    const pool = fullOrder.slice(1, 8);
    seededCup = pool[Math.floor(r() * pool.length)] || null;
    cupW = seededCup;
    cupR = null;
  }
  if (fullOrder.length < (def.format === "four" ? 4 : 2)) return null;
  const seeds = [];
  const reasons = {};
  const add = (id, why) => {
    if (id == null || seeds.includes(id)) return false;
    seeds.push(id);
    reasons[id] = why;
    return true;
  };
  const nextLeague = () => {
    const i = fullOrder.findIndex((id) => !seeds.includes(id));
    if (i < 0) return;
    add(fullOrder[i], seededRun ? `Seeded ${ORD(seeds.length + 1)}` : i === 1 ? `${leagueName} runners-up` : `${ORD(i + 1)} in ${theLeague(leagueName)}`);
  };
  const L1 = fullOrder[0];
  const L2 = fullOrder[1];
  add(L1, seededRun ? "Top seed" : `${leagueName} champions`);
  const cupWhy = (w) => (seededRun ? "Seeded (cup side)" : w);
  if (def.format === "four") {
    if (!(cupW && add(cupW, cupWhy(`${cupName} winners`)))) nextLeague();
    if (!add(L2, seededRun ? `Seeded ${ORD(seeds.length + 1)}` : `${leagueName} runners-up`)) nextLeague();
    if (!(cupR && add(cupR, `${cupName} runners-up`))) nextLeague();
  } else if (!(cupW && add(cupW, cupWhy(`${cupName} winners`)))) {
    // The double: league runners-up (Portugal: the cup runners-up)
    if (!(def.double === "cup2" && cupR && add(cupR, `${cupName} runners-up`))) nextLeague();
  }
  // A league champion that won the cup too
  if (!seededRun && cupW && cupW === L1) reasons[L1] = `${leagueName} & ${cupName} winners`;
  const need = def.format === "four" ? 4 : 2;
  while (seeds.length < need && seeds.length < fullOrder.length) nextLeague();
  if (seeds.length < need) return null;
  return { seeds, reasons, seeded: seededRun };
}

/** UEFA Super Cup entrants: last season's Champions League and Europa League winners. */
export function uefaSuperCupEntrants(world) {
  const realNames = world.realNames !== false;
  const last = lastSeason(world);
  const [ucl, uel] = ["UCL", "UEL"].map((k) => EURO_COMPS.find((c) => c.key === k));
  let a = last?.europe?.UCL != null ? String(last.europe.UCL) : null;
  let b = last?.europe?.UEL != null ? String(last.europe.UEL) : null;
  if (a && b && world.teams?.[a] && world.teams?.[b] && a !== b) {
    return { seeds: [a, b], reasons: { [a]: `${euroCompName(ucl, realNames)} winners`, [b]: `${euroCompName(uel, realNames)} winners` }, seeded: false };
  }
  if (last) return null; // a season was played but the winners weren't kept (old save)
  // A new career: the strongest clubs of this season's two fields
  const best = (k, not) =>
    [...(world.europe?.comps?.[k]?.order || [])].map(String).filter((id) => id !== not && world.teams?.[id]).sort((x, y) => rating(world, y) - rating(world, x))[0];
  // (from another country than the first, when there is one)
  const countryOf = (id) => {
    const k = Object.keys(world.leagues || {}).find((lk) => (world.leagues[lk].teams || []).some((x) => String(x) === id));
    return k ? world.meta?.[k]?.country || null : world.teams?.[id]?.nationality || null;
  };
  a = best("UCL");
  const ca = a ? countryOf(a) : null;
  b = [...(world.europe?.comps?.UEL?.order || [])].map(String).filter((id) => id !== a && world.teams?.[id] && (!ca || countryOf(id) !== ca)).sort((x, y) => rating(world, y) - rating(world, x))[0] || best("UEL", a);
  if (!a || !b) return null;
  return { seeds: [a, b], reasons: { [a]: `Top seed (${euroCompName(ucl, realNames)})`, [b]: `Top seed (${euroCompName(uel, realNames)})` }, seeded: true };
}

const newTie = (h, a) => ({ h, a, hg: null, ag: null, p: null, w: null });

function makeCup(world, key, ent) {
  const def = superCupDef(key);
  const four = def.format === "four";
  const [s1, s2, s3, s4] = ent.seeds;
  const country = key === "UEFA" ? null : key;
  return {
    key,
    country,
    flag: key === "UEFA" ? "\u{1F1EA}\u{1F1FA}" : WORLD_COUNTRIES.find((c) => c.country === key)?.flag || "",
    name: superCupName(key, world.realNames !== false),
    format: def.format,
    timing: def.timing,
    season: world.season || 1,
    seeds: ent.seeds,
    reasons: ent.reasons,
    seeded: !!ent.seeded,
    // Semi-finals 1 v 4 and 2 v 3 (stored so a draw ceremony can replay them)
    draw: four ? { pairs: [[s1, s4], [s2, s3]] } : null,
    semis: four ? [newTie(s1, s4), newTie(s2, s3)] : null,
    final: four ? null : newTie(s1, s2),
    at: def.timing === "pre" ? { semis: 0, final: 0 } : { ...MID_AT },
    winner: null,
    runnerUp: null,
  };
}

/** This season's super cups for the whole world (+ the UEFA Super Cup). */
export function buildSuperCups(world) {
  const list = {};
  try {
    for (const country of Object.keys(SUPER_CUP_DEFS)) {
      const ent = superCupEntrants(world, country);
      if (ent) list[country] = makeCup(world, country, ent);
    }
    const u = uefaSuperCupEntrants(world);
    if (u) list.UEFA = makeCup(world, "UEFA", u);
  } catch (e) {
    console.warn("Super cups build failed:", e);
  }
  return { season: world.season || 1, list };
}

/** Play one tie on club ratings (neutral ground, penalties when level). */
export function simulateTie(tie, teams, seedStr) {
  if (!tie || tie.w) return tie;
  const r = seeded(hashStr(seedStr));
  const rh = teams?.[tie.h]?.rating;
  const ra = teams?.[tie.a]?.rating;
  const [hg, ag] = simulateScore(rh, ra, r, true);
  const p = hg === ag ? simulatePens(rh, ra, r) : null;
  return { ...tie, hg, ag, p, w: hg > ag || (p && p[0] > p[1]) ? tie.h : tie.a };
}

/** The final once both semi-finals are decided (winner of 1 v 4 is the nominal home side). */
export const finalFromSemis = (cup) => (cup.semis?.every((t) => t.w) ? newTie(cup.semis[0].w, cup.semis[1].w) : null);

/** Settle the winner fields once the final has a result. */
export function withResult(cup) {
  if (!cup?.final?.w || cup.winner) return cup;
  const w = cup.final.w;
  return { ...cup, winner: w, runnerUp: String(w) === String(cup.final.h) ? cup.final.a : cup.final.h };
}

/** Play everything due by `frac` (0–1) of the season. */
export function advanceSuperCup(cup, teams, frac) {
  if (!cup || cup.winner) return cup;
  // The manager's super cup is driven by his fixtures (superCupFlow.js) until he's out
  if (cup.user && !cup.user.skipped && !cup.user.out && frac < 1) return cup;
  let c = cup;
  if (c.semis && frac > 0 && frac >= c.at.semis && c.semis.some((t) => !t.w)) {
    c = { ...c, semis: c.semis.map((t, i) => simulateTie(t, teams, `${c.season}|${c.key}|sc|sf${i}`)) };
  }
  if (!c.final && c.semis) {
    const f = finalFromSemis(c);
    if (f) c = { ...c, final: f };
  }
  if (c.final && !c.final.w && frac > 0 && frac >= c.at.final) c = withResult({ ...c, final: simulateTie(c.final, teams, `${c.season}|${c.key}|sc|final`) });
  return c;
}

export function advanceSuperCups(sc, teams, frac) {
  if (!sc?.list) return sc;
  let changed = false;
  const list = {};
  for (const [k, cup] of Object.entries(sc.list)) {
    list[k] = advanceSuperCup(cup, teams, frac);
    if (list[k] !== cup) changed = true;
  }
  return changed ? { ...sc, list } : sc;
}

/** Compact record of the season's super cups for world.history: { key: { w, r, s } }. */
export function superCupRecord(sc) {
  const out = {};
  for (const [k, c] of Object.entries(sc?.list || {})) {
    if (c.winner) out[k] = { w: String(c.winner), r: c.runnerUp != null ? String(c.runnerUp) : null, s: tieScore(c.final) };
  }
  return out;
}

/** Past winners of a super cup, newest first: [{ season, winner, runnerUp, score }]. */
export function superCupWinners(world, key, n = 8) {
  return (world?.history || [])
    .filter((h) => h?.superCups?.[key]?.w)
    .slice(0, n)
    .map((h) => ({ season: h.season, winner: h.superCups[key].w, runnerUp: h.superCups[key].r, score: h.superCups[key].s || "" }));
}

/** Rounds for <BracketView> (four-club cups: semis + final; one-offs: the final). */
export function superCupBracketRounds(cup) {
  if (!cup) return [];
  const side = (t, k) => {
    const id = t?.[k] ?? null;
    return { id, score: t?.w ? (k === "h" ? t.hg : t.ag) : null, win: !!t?.w && String(t.w) === String(id) };
  };
  const tie = (t) => ({ top: side(t, "h"), bottom: side(t, "a"), note: t?.p ? `${t.p[0]}-${t.p[1]} pens` : "" });
  const rounds = [];
  if (cup.semis) rounds.push({ name: "Semi-finals", ties: cup.semis.map(tie) });
  rounds.push({ name: "Final", ties: [cup.final ? tie(cup.final) : { top: { id: null }, bottom: { id: null }, note: "" }] });
  return rounds;
}

/** The super cup a club plays in this season (manager's country first), or null. */
export function superCupsFor(world, id) {
  const sid = String(id);
  return Object.values(world?.superCups?.list || {}).filter((c) => (c.seeds || []).some((x) => String(x) === sid));
}

/** What winning a country's domestic cup earns next season (for the cup-final mail), or "". */
export function cupWinnerNote(country, realNames = true) {
  if (!country) return "";
  const parts = [];
  if (EURO_SLOTS[country]?.[1]) {
    parts.push(
      `a place in next season's ${euroCompName(EURO_COMPS[1], realNames, true)} league phase (if we qualify for the ${euroCompName(EURO_COMPS[0], realNames)} or ${euroCompName(EURO_COMPS[1], realNames)} through the league, the cup place passes down to the next club in the table)`,
    );
  }
  if (SUPER_CUP_DEFS[country]) parts.push(`a spot in the ${superCupName(country, realNames)}`);
  return parts.length ? `The cup also earns ${parts.join(", and ")}.` : "";
}
