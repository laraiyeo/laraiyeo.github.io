/**
 * pcMatch.js — the player's match day.
 *
 * The ordinary live engine (engine/liveMatchEngine.js) plays the match for
 * both sides, his club included: nobody asks him who should play or how. Part
 * of what his side would score (or stop) is taken out of the engine and comes
 * back as chances he plays himself (engine/arcade.js): how many and which
 * kind depends on his position, his team, the opponents, his form and his
 * place in the squad. A keeper has every chance of theirs that's on target
 * instead (keeperFaces): nothing goes in without him.
 *
 *   heroDay(state, match)         → will he start, sit on the bench or watch?
 *   createHeroMatch(state, match) → a live match with `m.hero`
 *   stepHero(m)                   → one minute; m.hero.chance is set when it's his turn
 *   arcadeFor(m) / settleChance(m, A) / autoChance(m)
 *   finishHero(m)                 → { result, hero } for FINALIZE_MATCHDAY
 */
import { PERIOD_CAP, retakeKick, pushMoment, createLiveMatch, getMatchLineup, makeSubstitution, stepMinute, scoreGoal, pushEvent, say, gkOf, bookPlayer, resolvePenalty, buildMatchResult, computeRates } from "../engine/liveMatchEngine";
import { createArcade, stepArcade, arcadeDone, botInput, mkRng } from "../engine/arcade";
import { createDrill } from "../engine/arcadeDrills";
import { MATCH_AIMS } from "./pcData";
import { clubCaptain, leaderOf } from "../engine/matchEvents";
import { activePerks, clamp, form, hasPerk, hashOf, isKeeper, kindOf, lineOf, myClub, myPlayer, overallOf, roll } from "./pcCore";
import { crowdOf, matchAttrs } from "./pcGrowth";
import { hurtRisk } from "./pcPeople";
import { autoPickXI, positionRating } from "../utils/formations";
import { teamById } from "../utils/teamLookup";
import { matchConditions } from "../utils/matchConditions";
import { diff, difficultyId, matchEdge } from "../utils/difficulty";
import { isDerby } from "../utils/fans";

const other = (s) => (s === "home" ? "away" : "home");
const sameId = (a, b) => String(a) === String(b);
export const heroSide = (state, match) => (sameId(match?.homeTeam, state.playerTeam) ? "home" : "away");
export const opponentOf = (state, match) => teamById(state, heroSide(state, match) === "home" ? match?.awayTeam : match?.homeTeam);
const avgOf = (list) => list.reduce((t, p) => t + (p.overall || 60), 0) / Math.max(1, list.length);

/** A derby, a cup tie or a side clearly better than his own. */
export function isBigMatch(state, match) {
  const me = myClub(state), opp = opponentOf(state, match);
  if (!me || !opp) return false;
  return isDerby(me, opp) || (match.isCup && !match.isFriendly) || avgOf([...(opp.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 11)) - avgOf([...(me.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 11)) > 5;
}

// ── Selection ────────────────────────────────────────────────────────────────
/** The formation the manager plays with him in the side: one that has his position. */
export const CLUB_SHAPES = { ST: ["4-3-3", "4-4-2", "4-2-3-1"], CF: ["4-4-2"], LW: ["4-3-3"], RW: ["4-3-3"], LM: ["4-4-2", "4-5-1"], RM: ["4-4-2", "4-5-1"], CAM: ["4-2-3-1"], CM: ["4-3-3", "4-4-2"], CDM: ["4-2-3-1", "4-3-3"], CB: ["4-4-2", "4-3-3", "4-2-3-1"], LB: ["4-3-3", "4-4-2"], RB: ["4-3-3", "4-4-2"], GK: ["4-3-3", "4-4-2", "4-2-3-1"] };

const ROLE_LIFT = { star: 5, key: 2.5, squad: 0, prospect: 0.5 };
/** What the manager makes of his place, and what the two of them have agreed for today: { slot, minute, off, gap, rival, why } */
export function heroDay(state, match) {
  const plan = state.pc.plan;
  return planned(sheetDay(state, match), plan?.kind && match && sameId(plan.matchId, match.id) ? plan.kind : null, match);
}
/** A day as agreed (playercareer/pcTalk.js). off: the minute he comes off; 46 is half-time. */
function planned(day, kind, match) {
  if (!kind || day.slot === "out") return day;
  const min = Math.round(roll(match.id, "agreed") * 6);
  if (kind === "rest") return { ...day, slot: "out", rested: true, agreed: kind, why: "Rested, as agreed" };
  if (kind === "second") return { ...day, slot: "bench", minute: 46, agreed: kind, why: "Second half only, as agreed" };
  if (kind === "first") return { ...day, slot: "start", off: 46, agreed: kind, why: "First half only, as agreed" };
  return day.slot === "start" ? { ...day, off: 58 + min, agreed: kind, why: "Limited minutes, as agreed" } : { ...day, minute: 68 + min, agreed: kind, why: "The last 20 minutes, as agreed" };
}
function sheetDay(state, match) {
  const pc = state.pc, team = myClub(state), me = myPlayer(state);
  if (!team || !me || !match) return { slot: "out", why: "No match", gap: -99 };
  if (me.injured > 0) return { slot: "out", injured: true, why: `Injured: ${me.injured} match${me.injured === 1 ? "" : "es"} to go`, gap: -99 };
  if (me.suspended > 0) return { slot: "out", suspended: true, why: `Suspended: ${me.suspended} match${me.suspended === 1 ? "" : "es"} to go`, gap: -99 };
  const lineup = heroLineup(state, "start");
  const slot = lineup.slot, rating = slot ? positionRating(me, slot.role) : me.overall;
  const rival = lineup.displaced;
  const wobble = (roll(match.id, pc.heroId, "sel") - 0.5) * 3, fit = me.fitness ?? 100;
  // The manager looks at more than the number: trust, form, contract, a friendly or an early cup round is a chance to rest the others
  const easy = match.isFriendly ? 7 : match.isCup && /round|first|second|third/i.test(match.round || "") ? 3 : 0;
  const young = me.age <= 21 ? 1.5 : 0;
  const mine = rating + (pc.manager - 50) * 0.11 + (form(pc) - 6.8) * 2.6 + (ROLE_LIFT[pc.contract?.role] || 0) + easy + young + wobble - (fit < 62 ? (62 - fit) * 0.4 : 0) + (pc.captain ? 4 : 0);
  const gap = mine - (rival ? rival.rating : rating - 4);
  const who = rival?.player?.name || null, base = { gap, rival: rival?.player || null, role: slot?.role || pc.role, fit };
  if (gap >= -1.2) return { ...base, slot: "start", why: gap > 6 ? "First name on the team sheet" : gap > 1.5 ? "In the starting eleven" : who ? `Gets the nod ahead of ${who}` : "In the starting eleven" };
  if (gap < -17 && roll(match.id, pc.heroId, "bench") < 0.5) return { ...base, slot: "out", why: fit < 55 ? "Rested: the legs are empty" : "Left out of the squad" };
  const chance = clamp(1.02 + gap * 0.045, 0.3, 0.97) * (pc.manager > 60 ? 1.1 : 1);
  const on = roll(match.id, pc.heroId, "on") < chance, minute = Math.round(clamp(56 - gap * 0.9 + (roll(match.id, "min") - 0.5) * 16, 46, 82));
  return { ...base, slot: "bench", minute: on ? minute : null, why: fit < 62 ? "On the bench: he looks tired" : who ? `On the bench: ${who} starts` : "On the bench" };
}

/** The club's team sheet with him in it (or not): the best eleven the manager has. (`team`: another side he's in, his country's) */
export function heroLineup(state, how, team = myClub(state)) {
  const me = myPlayer(state), pc = state.pc;
  const formation = team.pcShape || team.formation || "4-3-3";
  const pool = team.players.filter((p) => !(p.injured > 0) && !(p.suspended > 0) && !p.loanedOut && p.id !== me.id);
  const fresh = pool.filter((p) => (p.fitness ?? 100) >= 62), use = fresh.length >= 14 && fresh.some((p) => p.position === "GK") ? fresh : pool;
  const entries = autoPickXI(use, formation).map((e) => ({ ...e }));
  const best = entries.map((e, i) => ({ i, e, r: positionRating(me, e.slot.role), other: e.player ? positionRating(e.player, e.slot.role) : 0 }))
    .filter((x) => (x.e.slot.role === "GK") === isKeeper(pc)).sort((a, b) => b.r - a.r || a.other - b.other)[0];
  const displaced = best?.e.player ? { player: best.e.player, rating: best.other } : null;
  if (how === "start" && best) entries[best.i].player = me;
  const ids = new Set(entries.map((e) => e.player?.id));
  const bench = team.players.filter((p) => !(p.injured > 0) && !(p.suspended > 0) && !p.loanedOut && !ids.has(p.id) && p.id !== me.id).sort((a, b) => b.overall - a.overall);
  const gk = bench.find((p) => p.position === "GK"), subs = [...(how === "bench" ? [me] : []), ...(gk ? [gk] : []), ...bench.filter((p) => p !== gk)].slice(0, 9);
  return { formation, slot: best?.e.slot || null, displaced, savedLineup: { formation, slots: entries.map((e) => ({ playerId: e.player?.id || null })), substitutes: subs.map((p) => p.id) } };
}

/** The eleven the manager would send out with him in it. */
function expectedXI(state) {
  const by = new Map((myClub(state)?.players || []).map((p) => [p.id, p]));
  return heroLineup(state, "start").savedLineup.slots.map((x) => by.get(x.playerId)).filter(Boolean);
}
/** Penalties, free kicks and corners are his when no outfield player on the pitch has a higher overall. */
export function dutiesOf(state, starters = null) {
  const mine = !isKeeper(state.pc) && sameId(leaderOf(starters || expectedXI(state), null, { outfield: true })?.id, state.pc.heroId);
  return { pens: mine, fks: mine, corners: mine };
}
/** Who has the armband and the set pieces, and what it would take: { captain, taker, cap, takes, text } */
export function leadersOf(state) {
  const club = myClub(state), me = myPlayer(state);
  if (!club || !me) return null;
  const captain = clubCaptain(club), taker = leaderOf(expectedXI(state), null, { outfield: true }), cap = sameId(captain?.id, me.id), takes = sameId(taker?.id, me.id), one = sameId(captain?.id, taker?.id), sets = "penalties, free kicks and corners";
  const need = (p) => `At ${Math.min(99, p.overall)} overall it's you.`, who = (p) => `${p.name} (${p.overall})`;
  const text = cap && takes ? `You wear the armband and take ${sets}: at ${me.overall} you're the highest overall.`
    : cap ? `You wear the armband: at ${me.overall} you're the highest overall.${taker ? ` ${who(taker)} takes ${sets}${isKeeper(state.pc) ? ", as the best outfield player" : ""}.` : ""}`
    : takes ? `You take ${sets}: the highest overall of the outfield players. ${who(captain)} wears the armband.`
    : one ? `${who(captain)} wears the armband and takes ${sets}: the highest overall. ${need(captain)}`
    : `${captain ? `${who(captain)} wears the armband: the highest overall. ${need(captain)}` : ""}${taker ? ` ${who(taker)} takes ${sets}.` : ""}`;
  return { captain, taker, cap, takes, text };
}

// ── What comes his way ───────────────────────────────────────────────────────
// n: chances in ninety minutes of an even game (for a 70 overall, where that counts); mix: what they are.
// What the matchup and his overall make of n: chanceRate
export const CHANCE_PLAN = {
  ST: { n: 2.75, mix: { through: 26, box: 27, cross: 22, counter: 13, create: 5, press: 7 } },
  W: { n: 3.15, mix: { wing: 33, counter: 19, through: 14, box: 15, create: 11, press: 8 } },
  CAM: { n: 3.15, mix: { create: 38, box: 21, through: 11, counter: 10, wing: 9, press: 11 } },
  CM: { n: 3.25, mix: { create: 45, box: 7, counter: 7, wing: 5, press: 23, defend: 13 } },
  CDM: { n: 3.8, mix: { press: 35, defend: 28, create: 27, box: 10 } },
  FB: { n: 4.0, mix: { defend: 34, wing: 25, press: 20, create: 13, counter: 8 } },
  CB: { n: 4.1, mix: { defend: 56, press: 34, create: 10 } },
  GK: { n: 8, mix: { keeper: 34, keeperOne: 17, keeperLong: 18, keeperCross: 9, keeperCorner: 14, keeperFk: 8 } }, // (only a guide: his come out of what the others really get up to, keeperFaces)
};
const DEFENDING = new Set(["defend", "press", "keeper", "keeperOne", "keeperLong", "keeperCross", "keeperCorner", "keeperFk", "keeperPen"]);
// The goals one of his chances stands for, at either end: that much is taken off what the engine scores by itself
const WORTH = { ST: [0.206, 0], W: [0.15, 0.06], CAM: [0.14, 0.09], CM: [0.12, 0.08], CDM: [0.13, 0.1], FB: [0.13, 0.11], CB: [0.17, 0.11], GK: [0, 0] };
const BACKS = new Set(["CB", "FB", "GK"]);

/** Match objectives: more of them, and harder ones, as the difficulty goes up. */
export function pickAims(state, match) {
  const pc = state.pc, line = lineOf(pc), n = { easy: 2, normal: 3, hard: 3, extreme: 4 }[difficultyId(state)] || 3;
  const pool = MATCH_AIMS.filter((a) => a.lines.includes(line)), hardOk = { easy: 0, normal: 1, hard: 2, extreme: 2 }[difficultyId(state)] ?? 1;
  const list = [...pool].sort((a, b) => roll(match.id, a.id, pc.heroId) - roll(match.id, b.id, pc.heroId)), out = [];
  let hard = 0;
  for (const a of list) {
    if (out.length >= n) break;
    if (a.hard && hard >= hardOk) continue;
    if ((a.id === "brace" && out.includes("score")) || (a.id === "score" && out.includes("brace")) || (a.id === "win2" && out.includes("win3")) || (a.id === "win3" && out.includes("win2")) || (a.id === "rate7" && out.includes("rate8")) || (a.id === "rate8" && out.includes("rate7")) || (a.id === "clean" && out.includes("concede1")) || (a.id === "concede1" && out.includes("clean"))) continue;
    out.push(a.id);
    if (a.hard) hard++;
  }
  return out;
}

const HERO_STATS = () => ({ goals: 0, assists: 0, shots: 0, onTarget: 0, keyPasses: 0, passes: 0, passesOk: 0, dribbles: 0, won: 0, saves: 0, penSaves: 0, conceded: 0, yellow: 0, red: 0, fouled: 0, fouls: 0, chances: 0, wasted: 0, errors: 0, pens: 0, distance: 0, tackles: 0, interceptions: 0, lost: 0 });

// ── The match ────────────────────────────────────────────────────────────────
/** A side that can't put eleven out (a guest whose squad isn't loaded) gets stand-ins. */
function fullSide(team) {
  const fit = (team?.players || []).filter((p) => !(p.injured > 0) && !(p.suspended > 0) && !p.loanedOut), keepers = fit.filter((p) => p.position === "GK").length;
  if (fit.length >= 14 && keepers) return team;
  const lvl = Math.round(fit.length ? avgOf(fit) - 3 : team?.reputation ? clamp(team.reputation - 4, 50, 82) : 62), out = [];
  const spots = [...(keepers ? [] : ["GK"]), "DEF", "DEF", "MID", "MID", "FWD", "DEF", "DEF", "MID", "FWD", "MID", "FWD", "DEF", "MID", "FWD", "DEF", "MID"];
  for (let i = 0; fit.length + out.length < 16 && i < spots.length; i++) out.push(standIn(team?.id, i, spots[i], lvl));
  return { ...team, players: [...(team?.players || []), ...out] };
}
const SURNAMES = ["Hale", "Okafor", "Lindt", "Marsh", "Pereira", "Novak", "Doyle", "Santos", "Berg", "Kaya", "Moreau", "Ricci", "Walsh", "Diaz", "Holm", "Petrov", "Osei"];
const standIn = (teamId, i, position, lvl) => {
  const v = (k, d) => clamp(Math.round(lvl + d + (roll(teamId, i, k) - 0.5) * 8), 30, 90), gk = position === "GK", n = Math.floor(roll(teamId, i, "n") * SURNAMES.length);
  return {
    id: `fill_${teamId}_${i}`, name: `${String.fromCharCode(65 + ((n * 7 + i) % 26))}. ${SURNAMES[(n + i) % SURNAMES.length]}`, position, originalPositions: { GK: "GK", DEF: "CB", MID: "CM", FWD: "ST" }[position], overall: clamp(lvl, 40, 88), potential: clamp(lvl, 40, 88), age: 24, jerseyNumber: 2 + i,
    pace: v("p", 0), shooting: v("s", position === "FWD" ? 3 : -10), passing: v("a", position === "MID" ? 3 : -3), dribbling: v("d", 0), defending: v("e", position === "DEF" ? 4 : -14), physical: v("h", 0), ...(gk ? { shooting: 25, defending: 30 } : {}), fitness: 95, morale: 75, statistics: {}, standIn: true,
  };
};

/** opts: { seed, day, teams: { home, away }, match extras } — teams given for internationals */
export function createHeroMatch(state, match, opts = {}) {
  const pc = state.pc, side = opts.side || heroSide(state, match), seed = opts.seed ?? hashOf(`${match.id}|${pc.heroId}|${state.currentSeason}`);
  const day = opts.day || heroDay(state, match);
  let homeTeam = opts.teams?.home || teamById(state, match.homeTeam), awayTeam = opts.teams?.away || teamById(state, match.awayTeam);
  const how = day.slot === "start" ? "start" : day.slot === "bench" ? "bench" : "out";
  if (!opts.teams) {
    const sheet = heroLineup(state, how), mine = { ...myClub(state), formation: sheet.formation, savedLineup: sheet.savedLineup };
    if (how === "out") mine.players = mine.players.filter((p) => p.id !== pc.heroId);
    if (side === "home") homeTeam = mine;
    else awayTeam = mine;
  } else if (opts.teams[side]?.players?.some((p) => p.id === pc.heroId)) {
    // His country: the same word of the coach, so "in the starting eleven" means he's in it
    const team = opts.teams[side], sheet = heroLineup(state, how, { ...team, pcShape: (CLUB_SHAPES[pc.role] || ["4-3-3"])[0] }), mine = { ...team, formation: sheet.formation, savedLineup: sheet.savedLineup };
    if (how === "out") mine.players = mine.players.filter((p) => p.id !== pc.heroId);
    if (side === "home") homeTeam = mine;
    else awayTeam = mine;
  }
  homeTeam = fullSide(homeTeam);
  awayTeam = fullSide(awayTeam);
  const conditions = opts.conditions !== undefined ? opts.conditions : matchConditions(state, match, homeTeam);
  const lift = matchEdge(state) + (pc.team - 50) * 0.012 + (side === "home" && !opts.teams ? (crowdOf(pc) - 50) * 0.006 : 0) + (hasPerk(pc, "leader") && how === "start" ? 0.9 : 0);
  // Nobody at the club is "the user": the manager's side makes its own changes
  const m = createLiveMatch({ match, homeTeam, awayTeam, playerTeamId: null, seed, conditions, homeEdge: opts.homeEdge ?? 0.6, boosts: { [side]: { strength: lift } } });
  const big = opts.big ?? isBigMatch(state, match), kind = kindOf(pc);
  const mine = m[side], started = mine.onPitch.some((p) => p.id === pc.heroId);
  if (started || mine.bench.some((p) => p.id === pc.heroId)) m.heroId = pc.heroId;
  m.hero = {
    id: pc.heroId, side, kind, day, name: pc.short, big, started, on: false, onAt: null, offAt: null, planned: day.slot === "bench" ? day.minute : null, leaves: day.slot === "start" ? day.off ?? null : null, stats: HERO_STATS(), points: 0, chance: null, queue: [], history: [],
    rng: mkRng(seed ^ 0x5bd1e995), last: -5, perks: activePerks(pc), attrs: matchAttrs(state, { big, home: !opts.teams && side === "home" }), risk: hurtRisk(pc), duties: { pens: false, fks: false, corners: false }, help: diff(state, "aim"), rivals: difficultyId(state) === "easy" ? 0.88 : difficultyId(state) === "hard" ? 1.1 : difficultyId(state) === "extreme" ? 1.2 : 1,
    rate: (0.82 + diff(state, "chance") * 0.18) * diff(state, "chance") ** 0.5, trait: pc.traits, form: form(pc), overall: overallOf(pc), aims: opts.noAims ? [] : pickAims(state, match), background: (roll(match.id, pc.heroId, "day") - 0.5) * 0.7,
  };
  m.heroTakes = (s, k, loc) => {
    const his = heroTakes(m, s, k, loc);
    // (in the very last minute of a half the whistle waits for what's his: that minute is played on)
    if (his && m.hero.queue.length && m.minute >= lastMinute(m)) m.minute--;
    return his;
  };
  scaleTeam(m);
  if (started) comesOn(m, 0);
  leads(m);
  return m;
}
/** The minute the whistle goes in, this half. */
const lastMinute = (m) => PERIOD_CAP[m.period] + (m.stoppage?.[{ "1H": "first", "2H": "second", ET1: "et1", ET2: "et2" }[m.period]] || 0);
/** Armband and set pieces go to the highest overall of those on the pitch right now. */
function leads(m) {
  const h = m.hero, s = m[h.side], mine = h.on && h.kind !== "GK" && sameId(leaderOf(s.onPitch, null, { outfield: true })?.id, h.id);
  h.duties = { pens: mine, fks: mine, corners: mine };
  s.captain = leaderOf(s.onPitch)?.id ?? s.captain;
}

const onPitch = (m) => m[m.hero.side].onPitch.some((p) => p.id === m.hero.id);
function comesOn(m, minute) {
  m.hero.on = true;
  m.hero.onAt = minute;
  scaleTeam(m);
}
/** While he's on, part of the goals is left for him; when he isn't, the team plays without him. */
function scaleTeam(m) {
  // (past the usual number every further chance of a good player is worth more than the last)
  const h = m.hero, c = chanceRate(m), k = h.on ? 1 : 0, sum = (def) => Object.entries(c).reduce((t, [kind, v]) => t + (DEFENDING.has(kind) === def ? v * 93 : 0), 0), [wa, wd] = WORTH[h.kind], n = sum(false), n0 = CHANCE_PLAN[h.kind].n;
  const a = clamp(1 - (Math.min(n, n0) * wa + Math.max(0, n - n0) * wa * 1.6) / Math.max(0.2, c.us), 0.3, 1), d = clamp(1 - (sum(true) * wd) / Math.max(0.2, c.them), 0.12, 1);
  m.heroScale = { [h.side]: { goal: 1 - (1 - a) * k, shot: 1 - (1 - a) * 0.5 * k }, [other(h.side)]: { goal: h.kind === "GK" && h.on ? 1.3 : 1 - (1 - d) * k, shot: 1 } }; // (what's a goal without him is only a good chance with him there)
}
const goesOff = (m) => {
  m.hero.on = false;
  m.hero.offAt = m.minute;
  scaleTeam(m);
};

const queue = (m, kind, extra = {}) => m.hero.queue.push({ kind, side: DEFENDING.has(kind) ? other(m.hero.side) : m.hero.side, ...extra });

/** The engine asks: is this set piece his? True = he takes (or faces) it. */
function heroTakes(m, side, kind, loc) {
  const h = m.hero;
  if (!h.on || h.auto) return false;
  if (kind === "penalty") {
    if (side === h.side && h.duties.pens) {
      winPenalty(m, side);
      queue(m, "penalty");
      return true;
    }
    if (side !== h.side && h.kind === "GK") {
      winPenalty(m, side);
      const s = m[side], named = s.onPitch.find((p) => p.id === s.penaltyTaker);
      queue(m, "keeperPen", { takerId: (named || leaderOf(s.onPitch, null, { outfield: true }))?.id });
      return true;
    }
    return false;
  }
  if (h.kind === "GK" && side !== h.side) return keeperFaces(m, side, kind, loc);
  if (kind === "free_kick" && side === h.side && h.duties.fks) {
    // (engine metres, both sides attacking x = 105)
    queue(m, "freekick", { loc: { u: clamp(loc.x + 4, 74, 86), v: loc.y } });
    return true;
  }
  if (kind === "corner" && side === h.side) {
    const mine = h.duties.corners ? 0.36 : h.kind === "CB" ? 0.08 : h.kind === "ST" ? 0.07 : 0;
    if (h.rng() >= mine) return false;
    m.stats.corners[side === "home" ? 0 : 1]++;
    pushEvent(m, side, "corner", {});
    queue(m, h.duties.corners ? "corner" : "cornerIn");
    return true;
  }
  return false;
}
// ── In goal ──────────────────────────────────────────────────────────────────
const drawn = (rng, list, w) => {
  let u = rng() * list.reduce((t, p) => t + w(p), 0);
  return list.find((p) => (u -= w(p)) <= 0) || list[list.length - 1] || null;
};
const SHOOTS = { FWD: 3, MID: 1.5, DEF: 0.4 }, HEADS = { FWD: 2, DEF: 1.8, MID: 0.8 }, MAKES = { MID: 2.5, FWD: 1.8, DEF: 0.6 }, CLEARS = { DEF: 3, MID: 1.5, FWD: 0.4 };
const shootsW = (p) => (p.overall || 60) ** 1.6 * (SHOOTS[p.position] || 0.1), headsW = (p) => (p.physical || p.overall || 60) * (HEADS[p.position] || 0.1), makesW = (p) => (p.overall || 60) ** 1.4 * (MAKES[p.position] || 0.1), clearsW = (p) => (p.defending || 50) * (CLEARS[p.position] || 0.1);
const field = (m, side) => m[side].onPitch.filter((p) => p.position !== "GK" && p.id !== m.hero.id);
/** One of these kinds, by weight. */
const oneOf = (rng, mix) => {
  const all = Object.entries(mix);
  return drawn(rng, all, (x) => x[1])[0];
};
/**
 * The other side has a chance and he's in goal. What would be a goal, and what
 * would be on target, is his to face; what never gets there (into a body, wide,
 * headed clear) happens without him. Always true: the engine leaves it alone.
 */
function keeperFaces(m, side, kind, loc) {
  const h = m.hero, r = h.rng, i = side === "home" ? 0 : 1, men = field(m, side);
  if (!["goal", "shot", "corner", "free_kick"].includes(kind) || !men.length) return false;
  const face = (k, extra = {}) => {
    const head = k === "keeperCross" || k === "keeperCorner";
    queue(m, k, { takerId: (extra.taker || drawn(r, men, head ? headsW : shootsW))?.id, big: extra.big, loc: extra.loc });
    return true;
  };
  const won = () => (m.stats.corners[i]++, pushEvent(m, side, "corner", {}));
  if (kind === "goal") {
    const k = oneOf(r, { keeperOne: 46, keeper: 27, keeperCross: 10, keeperCorner: 12, keeperLong: 5 });
    if (k === "keeperCorner") won();
    return face(k, { big: true });
  }
  if (kind === "shot") {
    // (a siege is a siege, but he hasn't got all day: after ten of them more go wide)
    if (r() < 0.5 * 0.82 ** Math.max(0, h.stats.chances - 9)) return face(oneOf(r, { keeper: 45, keeperLong: 38, keeperCross: 17 }));
    return neverThere(m, side, men);
  }
  if (kind === "corner") {
    won();
    return r() < 0.3 ? face("keeperCorner") : neverThere(m, side, men, "corner");
  }
  const s = m[side], taker = men.find((p) => p.id === s.freeKickTaker) || leaderOf(men);
  pushEvent(m, side, "free_kick", { player: taker?.name, playerId: taker?.id });
  if (Math.hypot(105 - loc.x, loc.y - 34) < 27 && r() < 0.62) return face("keeperFk", { taker, loc: { u: 105 - loc.x, v: loc.y } });
  return neverThere(m, side, men, "free_kick", { taker, loc });
}
/** An effort of theirs that doesn't trouble him: a body in the way, or wide. */
function neverThere(m, side, men, route = "attack", { taker = null, loc } = {}) {
  const h = m.hero, r = h.rng, opp = other(side), i = side === "home" ? 0 : 1, corner = route === "corner", fk = route === "free_kick", gk = gkOf(m, opp);
  const who = taker || drawn(r, men, corner ? headsW : shootsW), back = drawn(r, field(m, opp), clearsW), by = back ? { player: back.name, playerId: back.id } : {};
  const u = r(), out = corner ? (u < 0.72 ? "cleared" : "wide") : fk ? (u < 0.45 ? "wall" : "wide") : u < 0.29 ? "blocked" : u < 0.35 ? "post" : "wide";
  if (out !== "cleared") {
    m.stats.shots[i]++;
    m.stats.xg[i] += 0.03 + r() * 0.06;
    pushEvent(m, side, "shot_off_target", { player: who.name, playerId: who.id, ...(out === "blocked" ? { blocked: true } : out === "post" ? { woodwork: true } : {}) });
  }
  if (out === "blocked" && back) pushEvent(m, opp, "blocked_shot", by);
  if (out === "cleared" && back) (pushEvent(m, opp, "clearance", by), pushEvent(m, opp, "aerial_duel_won", by));
  const line = { cleared: `Corner to ${m[side].name}. ${back?.name || "A head"} gets it clear.`, wall: `${who.name}'s free kick smashes into the wall.`, blocked: `${who.name}'s shot is blocked by ${back?.name || "a defender"}.`, post: `OFF THE POST! ${who.name} is so close to scoring!` }[out]
    || (corner ? `${who.name} gets his head to the corner but it loops over.` : fk ? `${who.name} curls the free kick just wide of the post.` : [`${who.name} drags his shot wide.`, `${who.name} fires over the bar.`, `${h.name} watches ${who.name}'s effort all the way wide.`][Math.floor(r() * 3)]);
  say(m, line, out === "cleared" || out === "wall" ? "set" : "chance", side);
  const lead = men.length > 1 ? men.find((p) => p !== who) : null;
  pushMoment(m, corner ? { kind: "corner", side, outcome: out, cornerSide: r() < 0.5 ? "top" : "bottom", players: { taker: lead?.id, target: who.id, gk: gk?.id, defender: back?.id }, scorerName: who.name }
    : fk ? { kind: "free_kick", side, outcome: out, loc, players: { taker: who.id, gk: gk?.id }, scorerName: who.name }
    : { kind: "attack", side, outcome: out, finish: out === "blocked" ? "edge" : r() < 0.4 ? "long" : "through", players: { shooter: who.id, gk: gk?.id, blocker: back?.id }, scorerName: who.name });
  return true;
}

function winPenalty(m, side) {
  const opp = other(side), backs = m[opp].onPitch.filter((p) => p.position === "DEF" && p.id !== m.heroId), fouler = backs[Math.floor(m.hero.rng() * backs.length)] || m[opp].onPitch.find((p) => p.id !== m.heroId);
  const list = m[side].onPitch.filter((p) => p.position === "FWD"), victim = list[Math.floor(m.hero.rng() * list.length)] || m[side].onPitch[1] || m[side].onPitch[0];
  m.stats.fouls[opp === "home" ? 0 : 1]++;
  pushEvent(m, opp, "foul", { player: fouler?.name, playerId: fouler?.id });
  pushEvent(m, side, "penalty", { player: side === m.hero.side ? m.hero.name : undefined, playerId: side === m.hero.side ? m.hero.id : undefined });
  say(m, `PENALTY! ${fouler?.name} brings down ${victim?.name} in the box!`, "penalty", side);
}

/** Metres a minute, by position (the running between his moments). */
const RUN = { GK: 54, CB: 98, FB: 112, CDM: 116, CM: 121, CAM: 114, W: 111, ST: 102 };
/** How far he has run, in kilometres. */
export const distanceOf = (m) => ((m.hero.run || 0) + (m.hero.stats.distance || 0)) / 1000;

/** One minute. When something falls to him, `m.hero.chance` = { kind, side, minute, loc } and the match waits. */
export function stepHero(m) {
  const h = m.hero, mine = m[h.side];
  if (h.chance || m.period === "FT") return m;
  if (h.queue.length && nextUp(m)) return m;
  const before = mine.fitness[h.id], seen = m.events.length, clock = m.minute;
  stepMinute(m);
  if (h.on && m.minute > clock) h.run = (h.run || 0) + RUN[h.kind] * (0.82 + (mine.fitness[h.id] ?? 80) / 500) * (0.88 + 0.24 * roll(m.matchId, h.id, m.minute));
  if (h.on) partOf(m, seen);
  // Subs made by the bench: on or off?
  const now = onPitch(m);
  if (now && !h.on) comesOn(m, m.minute);
  if (!now && h.on) goesOff(m);
  if (h.on && before != null && h.perks.includes("engine")) mine.fitness[h.id] += (before - mine.fitness[h.id]) * 0.25;
  const live = m.period === "1H" || m.period === "2H" || m.period === "ET1" || m.period === "ET2";
  if (!live) return m;
  // (46 is the first minute after the break, not the first one of stoppage time)
  const due = (at) => at != null && m.minute >= at && (at < 46 || m.period !== "1H");
  if (!h.on && h.offAt == null && due(h.planned)) sendOn(m);
  if (h.on && due(h.leaves)) takeOff(m);
  leads(m);
  if (h.on && !h.queue.length) {
    maybeOff(m);
    if (h.on) maybeHurt(m);
    if (h.on) maybeBooked(m);
    if (h.on) chanceFor(m);
  }
  nextUp(m);
  return m;
}
/** The next thing waiting for him. If he's gone off since, somebody else sees to it. */
function nextUp(m) {
  const h = m.hero, q = h.queue.shift();
  if (!q) return false;
  if (!h.on) {
    h.queue.length = 0;
    if (q.kind === "penalty") resolvePenalty(m, h.side);
    return false;
  }
  h.chance = { ...q, minute: m.minute };
  return true;
}

// The simple balls: now and then the last pass of a team-mate's goal is his
const HAND_IN = { W: 0.17, CAM: 0.18, CM: 0.15, ST: 0.2, FB: 0.12, CDM: 0.08, CB: 0.03, GK: 0.008 };
function partOf(m, from) {
  const h = m.hero, team = m[h.side].teamId, me = m[h.side].onPitch.find((p) => p.id === h.id);
  for (let i = from; me && i < m.events.length; i++) {
    const g = m.events[i];
    if (g.type !== "goal" || g.teamId !== team || !g.assistId || g.playerId === h.id || h.rng() >= HAND_IN[h.kind] * (0.7 + h.attrs.vision / 200)) continue;
    const was = g.assist, k = m.events.slice(from).find((e) => e.type === "key_pass" && e.playerId === g.assistId);
    if (k) Object.assign(k, { player: me.name, playerId: me.id });
    Object.assign(g, { assist: me.name, assistId: me.id });
    [...m.commentary].slice(-3).forEach((c) => was && c.kind === "goal" && (c.text = c.text.split(was).join(me.name)));
    m.moments.slice(-2).forEach((x) => x.outcome === "goal" && (x.assistName = me.name));
    h.stats.assists++;
    h.stats.keyPasses++;
    add(m, 0.6);
    h.history.push({ points: 0.6, tone: "goal", title: "Assist", text: `${me.name} lays it off for ${g.player} to score.`, kind: "pass", type: "assist", minute: m.minute });
  }
}

function sendOn(m) {
  const h = m.hero, s = m[h.side], me = s.bench.find((p) => p.id === h.id);
  if (!me) return (h.planned = null);
  const kindPos = me.position, list = s.onPitch.filter((p) => p.position === kindPos), out = [...(list.length ? list : s.onPitch.filter((p) => p.position !== "GK"))].sort((a, b) => (s.fitness[a.id] ?? 100) * 0.5 + a.overall * 0.6 - ((s.fitness[b.id] ?? 100) * 0.5 + b.overall * 0.6))[0];
  if (s.subsUsed >= s.maxSubs) s.maxSubs++; // (the manager kept one for him)
  if (out && makeSubstitution(m, h.side, out.id, h.id, "tactical")) comesOn(m, m.minute);
  h.planned = null;
}
/** Off, as agreed before the match. */
function takeOff(m) {
  const h = m.hero, s = m[h.side], me = s.onPitch.find((x) => x.id === h.id), repl = s.bench.filter((b) => b.position === me?.position).sort((a, b) => b.overall - a.overall)[0] || (h.kind !== "GK" && s.bench.find((b) => b.position !== "GK"));
  h.leaves = null;
  if (!repl) return; // (nobody to take his place: he stays on)
  if (s.subsUsed >= s.maxSubs) s.maxSubs++;
  if (makeSubstitution(m, h.side, h.id, repl.id, "tactical")) goesOff(m);
}
function maybeOff(m) {
  const h = m.hero, s = m[h.side], min = m.minute, e = s.fitness[h.id] ?? 100;
  if (h.kind === "GK" || h.triedOff === min || min < 60 || s.subsUsed >= s.maxSubs || (!h.started && min - h.onAt < 25) || ![62, 70, 77, 83].includes(min)) return;
  h.triedOff = min;
  const rating = heroRating(m), p = (e < 52 ? 0.75 : e < 60 ? 0.35 : e < 66 ? 0.12 : 0) + (rating < 5.7 ? 0.35 : rating < 6.2 ? 0.1 : 0) - (rating > 7.6 ? 0.25 : 0) - (h.day.gap > 8 ? 0.15 : 0);
  if (h.rng() >= p) return;
  const me = s.onPitch.find((x) => x.id === h.id), repl = s.bench.filter((b) => b.position === me?.position).sort((a, b) => b.overall - a.overall)[0] || s.bench.find((b) => b.position !== "GK");
  if (repl && makeSubstitution(m, h.side, h.id, repl.id, e < 60 ? "fatigue" : "tactical")) goesOff(m);
}
function maybeHurt(m, risk = 0.00028) {
  const h = m.hero, s = m[h.side], e = s.fitness[h.id] ?? 100;
  const p = risk * (h.risk || 1) * (e < 50 ? 2.4 : e < 65 ? 1.5 : 1) * (h.perks.includes("bounceback") ? 0.5 : 1) * (1 - clamp((h.trait.pro - 30) / 200, 0, 0.3)) * (h.kind === "GK" ? 0.4 : 1);
  if (h.rng() >= p) return;
  s.injured.push(h.id);
  h.hurt = true;
  pushEvent(m, h.side, "injury", { player: h.name, playerId: h.id });
  say(m, `${h.name} is down... and he can't go on.`, "injury", h.side);
  const me = s.onPitch.find((x) => x.id === h.id), repl = s.bench.filter((b) => b.position === me?.position)[0] || s.bench.find((b) => b.position !== "GK") || s.bench[0];
  if (repl) {
    if (s.subsUsed >= s.maxSubs) s.maxSubs++;
    makeSubstitution(m, h.side, h.id, repl.id, "injury");
  } else s.onPitch = s.onPitch.filter((x) => x.id !== h.id);
  goesOff(m);
}

/** A foul away from the ball: mostly defenders and holding midfielders. */
function maybeBooked(m) {
  const h = m.hero, k = { CB: 1.2, CDM: 1.3, FB: 1, CM: 0.9, CAM: 0.5, W: 0.45, ST: 0.5, GK: 0.08 }[h.kind] || 0.6;
  if (h.rng() >= 0.0011 * k * (h.perks.includes("cleansheet") ? 0.5 : 1)) return;
  const s = m[h.side], me = s.onPitch.find((p) => p.id === h.id);
  if (!me || s.yellows[h.id]) return; // (on a yellow he keeps out of trouble)
  m.stats.fouls[h.side === "home" ? 0 : 1]++;
  pushEvent(m, h.side, "foul", { player: me.name, playerId: me.id });
  bookPlayer(m, h.side, me, false);
  h.stats.yellow++;
  h.stats.fouls++;
  h.points -= 0.3;
  say(m, `${me.name} goes into the book for a late challenge.`, "card", h.side);
}

/**
 * What falls to him a minute, by kind (and, not listed, the goals the engine
 * expects at either end: us, them). Up front it goes by his own overall and by
 * the matchup: the better he is and the weaker they are, the more he gets. At
 * the back it's the other way round: the stronger they are, the more there is
 * to stop, and how good he is himself has nothing to do with it.
 */
export function chanceRate(m) {
  const h = m.hero, plan = CHANCE_PLAN[h.kind], r = computeRates(m), us = h.side === "home" ? r.xgHome : r.xgAway, them = h.side === "home" ? r.xgAway : r.xgHome;
  const s = m[h.side], perk = (id) => h.perks.includes(id), mates = s.onPitch.filter((p) => p.id !== h.id), level = clamp((h.overall - avgOf(mates)) / 55, -0.2, 0.22);
  // 1 = fifteen overall points better than them (home edge, a man sent off and everything else included)
  const gap = clamp(((h.side === "home" ? 1 : -1) * (r.qh - r.qa)) / 15, -1.2, 1.4), back = BACKS.has(h.kind);
  const att = (back ? 1 + gap * 0.25 : (1 + gap * 0.5) * clamp(1 + (h.overall - 70) / 36, 0.72, 1.7) * (1 + level * 0.4)) * (1 + clamp((h.form - 6.8) * 0.12, -0.15, 0.2)) * (1 + clamp((h.trait.heart - 30) / 400, 0, 0.14)) * (perk("magnet") ? 1.18 : 1) * (!h.started && perk("supersub") ? 1.45 : 1);
  const def = (1 - gap * 0.46) * (perk("interceptor") ? 1.25 : 1);
  const out = Object.defineProperties({}, { us: { value: us }, them: { value: them } }), stops = (k) => DEFENDING.has(k) && (k !== "press" || back || h.kind === "CDM"); // (winning it high up is part of attacking)
  const tot = Object.values(plan.mix).reduce((a, b) => a + b, 0), tired = ((s.fitness[h.id] ?? 100) < 50 ? 0.8 : 1) * (h.duties.fks ? 0.88 : 1); // (the set pieces are his as well)
  Object.entries(plan.mix).forEach(([k, v]) => (out[k] = ((plan.n * v) / tot / 93) * (stops(k) ? def : att * h.rate) * tired * (perk("poacher") && (k === "box" || k === "cross") ? 1.55 : 1)));
  return out;
}
function chanceFor(m) {
  const h = m.hero;
  if (h.kind === "GK") return; // (his come from what the others do: keeperFaces)
  if (m.minute - h.last < 4 || (m.period === "1H" && m.minute > 47)) return;
  const rates = chanceRate(m), sum = Object.values(rates).reduce((a, b) => a + b, 0);
  // Off the bench he gets something to do before the end: at least one, whatever the clock says
  const due = !h.started && h.last < 0 && h.onAt != null && m.minute >= Math.max(h.onAt + 3, Math.min(88, h.onAt + 14));
  // (nothing else falls to him for four minutes after one: this wins them back)
  let u = h.rng() * (due ? sum * 0.999 : clamp(1 - sum * 3.7, 0.5, 1));
  for (const [k, v] of Object.entries(rates)) {
    if (u < v) {
      queue(m, k);
      return;
    }
    u -= v;
  }
}

// ── Playing one ──────────────────────────────────────────────────────────────
export function arcadeFor(m, chance = m.hero.chance, o = {}) {
  const h = m.hero, s = m[h.side], t = m[other(h.side)];
  return createArcade({
    kind: chance.kind, us: { players: s.onPitch, formation: s.formation }, them: { players: t.onPitch, formation: t.formation }, heroId: h.id, hero: h.attrs, perks: h.perks, energy: s.fitness[h.id] ?? 80,
    help: h.help, rivals: h.rivals, dir: o.dir || ((h.side === "home") === (m.period === "1H" || m.period === "ET1") ? 1 : -1), usKey: h.side, loc: chance.loc, shootout: !!o.shootout, takerId: o.takerId ?? chance.takerId, captain: sameId(s.captain, h.id), big: !!chance.big, seed: (o.seed ?? Math.floor(h.rng() * 4e9)) >>> 0, conditions: m.conditions,
  });
}

const nameOf = (m, id) => [...m.home.onPitch, ...m.away.onPitch, ...m.home.used, ...m.away.used].find((p) => p.id === id) || null;
const add = (m, points) => (m.hero.points += points);

/** What came of a chance goes into the match: score, events, his figures, the commentary. Returns { tone, title, text, points: what it did to his rating }. */
export function settleChance(m, A) {
  const before = m.hero.points, note = settle(m, A);
  if (note) note.points = m.hero.points - before;
  return note;
}
function settle(m, A) {
  const h = m.hero, ch = h.chance;
  if (!ch) return null;
  h.chance = null;
  h.last = m.minute;
  const r = A.result || { type: "time" }, side = h.side, opp = other(side), i = side === "home" ? 0 : 1, j = 1 - i, st = h.stats, as = A.stats || {};
  const me = nameOf(m, h.id) || { id: h.id, name: h.name }, by = nameOf(m, r.by), shooter = nameOf(m, r.shooter), gk = gkOf(m, opp), dead = ["penalty", "freekick", "corner"].includes(ch.kind);
  st.chances++;
  st.shots += as.shots || 0;
  st.passes += as.passes || 0;
  st.passesOk += as.passesOk || 0;
  st.dribbles += as.dribbles || 0;
  st.distance += as.distance || 0;
  st.tackles += as.tackles || 0;
  st.interceptions += as.interceptions || 0;
  add(m, Math.min(0.3, (as.dribbles || 0) * 0.12) + Math.min(0.15, (as.passesOk || 0) * 0.04));
  if (as.dribbles) for (let k = 0; k < as.dribbles; k++) pushEvent(m, side, "dribble", { player: me.name, playerId: me.id });
  // Twenty seconds flat out costs him
  const s = m[side];
  if (s.fitness[h.id] != null) s.fitness[h.id] = clamp(s.fitness[h.id] - (0.5 + (as.distance || 0) / 55) * (h.perks.includes("engine") ? 0.75 : 1), 20, 100);
  const out = (tone, title, text, kind = "chance", sd = side) => {
    if (text) say(m, text, kind, sd);
    const note = { tone, title, text, kind: ch.kind, type: r.type, minute: ch.minute };
    h.history.push(note);
    return note;
  };
  const mine0 = (as.shots || 0) > 0, mine = shooter ? r.shooter === h.id : (as.shots || 0) > 0;
  const shot = (on) => {
    const who = mine ? me : shooter || me;
    m.stats.shots[i]++;
    m.stats.xg[i] += ch.kind === "penalty" ? 0.76 : dead ? 0.08 : 0.2;
    if (on) {
      m.stats.shotsOnTarget[i]++;
      pushEvent(m, side, "shot_on_target", { player: who.name, playerId: who.id, ...(ch.kind === "penalty" ? { penalty: true } : {}) });
      if (r.type === "saved") {
        m.stats.saves[j]++;
        if (gk) pushEvent(m, opp, "save", { player: gk.name, playerId: gk.id });
      }
    } else pushEvent(m, side, "shot_off_target", { player: who.name, playerId: who.id, ...(ch.kind === "penalty" ? { penalty: true } : {}) });
    if (ch.kind === "penalty") pushEvent(m, side, "penalty_missed", { player: me.name, playerId: me.id, saved: on });
    if (mine) {
      if (on) (st.onTarget++, add(m, 0.12));
      if (["through", "box", "cross"].includes(ch.kind) && !on) (st.wasted++, add(m, -0.08));
      if (ch.kind === "penalty") add(m, -0.6);
    } else if (as.passesOk || dead) {
      st.keyPasses++;
      add(m, 0.22);
      pushEvent(m, side, "key_pass", { player: me.name, playerId: me.id });
    }
    return who;
  };
  const booked = (red = false) => {
    const c = bookPlayer(m, side, me, red);
    if (c === "yellow") (st.yellow++, add(m, -0.35));
    else (st.red++, add(m, -1.4), goesOff(m));
    return c;
  };
  // A shot of theirs that hit a body, the frame or nothing, and what else ends a keeper's moment
  const theirs = DEFENDING.has(ch.kind) && r.shooter && !m[side].onPitch.some((p) => p.id === r.shooter), keeping = h.kind === "GK" && String(ch.kind).startsWith("keeper");
  if (theirs && (r.type === "blocked" || (r.type === "wideThem" && r.post))) {
    const who = shooter || m[opp].onPitch[1], post = r.type !== "blocked";
    m.stats.shots[j]++;
    m.stats.xg[j] += ch.kind === "keeperPen" ? 0.76 : 0.08;
    pushEvent(m, opp, "shot_off_target", { player: who?.name, playerId: who?.id, ...(post ? { woodwork: true } : { blocked: true }) });
    if (ch.kind === "keeperPen") pushEvent(m, opp, "penalty_missed", { player: who?.name, playerId: who?.id });
    if (!post && by) pushEvent(m, side, "blocked_shot", { player: by.name, playerId: by.id });
    add(m, keeping ? 0.06 : 0.1);
    return post ? out("near", "Off the frame!", `${who?.name || "The striker"} hits the woodwork! ${me.name} was beaten.`, "chance", opp) : out("win", "Blocked", `${who?.name || "The striker"}'s shot is blocked${by ? ` by ${by.name}` : ""}.`, "chance", opp);
  }
  if (keeping && ["claimed", "won", "cleared", "out", "time", "held", "wide", "lost"].includes(r.type)) {
    const his = r.type === "claimed" || (r.type === "won" && r.by === h.id);
    if (!his) {
      add(m, 0.03);
      return out("win", r.type === "cleared" ? "Cleared" : "Danger over", r.type === "cleared" && by ? `${by.name} heads it clear.` : `${m[side].name} see the danger off.`, "info");
    }
    const high = ch.kind === "keeperCross" || ch.kind === "keeperCorner";
    st.won++;
    add(m, high ? 0.2 : 0.3);
    pushEvent(m, side, "ball_recovery", { player: me.name, playerId: me.id });
    return out("win", high ? "Claimed!" : "Off his feet!", high ? `${me.name} comes for it and takes it out of the air.` : `${me.name} is out quickly and takes it off the striker's feet!`);
  }
  switch (r.type) {
    case "goal": {
      const scorer = r.by === h.id || !by ? me : by, assister = r.assist && r.assist !== scorer.id ? nameOf(m, r.assist) : null;
      const how = ch.kind === "penalty" && !r.loose ? "penalty" : r.how || "open"; // (a rebound is a goal like any other)
      scoreGoal(m, side, scorer, how === "penalty" || how === "free_kick" ? null : assister, how);
      m.stats.xg[i] += ch.kind === "penalty" ? 0.76 : 0.35;
      if (scorer.id === h.id) {
        st.goals++;
        if (how !== "walked") {
          st.onTarget++;
          if (!as.shots) st.shots++;
        }
        if (how === "penalty") st.pens++;
        add(m, st.goals === 1 ? 1.15 : 0.85);
        const lines = how === "penalty" ? [`GOAL! ${me.name} sends ${gk?.name} the wrong way from the spot!`] : how === "free_kick" ? [`GOAL! ${me.name} bends the free kick in! ${gk?.name} never moved!`] : how === "header" ? [`GOAL! ${me.name} climbs highest and heads it home!`] : how === "walked" ? [`GOAL! ${me.name} goes round everybody and walks it into the net!`, `GOAL! ${me.name} doesn't even need a shot: he carries it over the line!`] : (r.D || 0) > 21 ? [`GOAL! ${me.name} from ${Math.round(r.D)} metres! What a strike!`] : [`GOAL! ${me.name} finishes past ${gk?.name}!`, `GOAL! ${me.name} makes no mistake!`, `GOAL! It had to be ${me.name}!`];
        return out("goal", st.goals === 3 ? "HAT-TRICK!" : "GOAL!", lines[Math.floor(h.rng() * lines.length)], "goal");
      }
      if (assister?.id === h.id) {
        st.assists++;
        st.keyPasses++;
        add(m, 0.8);
        return out("goal", "ASSIST!", `GOAL! ${me.name} picks out ${scorer.name}, who does the rest!`, "goal");
      }
      add(m, 0.2);
      return out("goal", "GOAL!", r.loose && mine0 ? `GOAL! ${scorer.name} puts away the rebound from ${me.name}'s shot!` : `GOAL! ${scorer.name} finishes a move ${me.name} was part of!`, "goal");
    }
    case "saved": {
      const who = shot(true);
      return out("near", "Saved!", ch.kind === "penalty" ? `SAVED! ${gk?.name} guesses right and denies ${me.name}!` : who.id === h.id ? `${me.name} hits the target, but ${gk?.name} keeps it out.` : `${me.name} sets up ${who.name}: saved by ${gk?.name}.`);
    }
    case "post": {
      const who = shot(false);
      return out("near", "Off the woodwork!", `${who.name} hits the frame of the goal! So close!`);
    }
    case "wide": {
      const who = shot(false);
      return out("miss", r.over ? "Over the bar" : "Wide", ch.kind === "penalty" ? `MISSED! ${me.name} puts the penalty ${r.over ? "over" : "wide"}!` : `${who.name} puts it ${r.over ? "over the bar" : "wide of the post"}.`);
    }
    case "blocked": {
      const who = shot(false);
      return out("miss", "Blocked", ch.kind === "freekick" ? `${who.name}'s free kick hits the wall.` : `${who.name}'s shot is blocked${by ? ` by ${by.name}` : ""}.`);
    }
    case "offside":
      m.stats.offsides[i]++;
      pushEvent(m, side, "offside", { player: (by || me).name, playerId: (by || me).id });
      add(m, -0.05);
      return out("miss", "Offside", `The flag is up against ${(by || me).name}.`, "info");
    case "foul": {
      st.fouled++;
      m.stats.fouls[j]++;
      const f = by || m[opp].onPitch[1];
      pushEvent(m, opp, "foul", { player: f?.name, playerId: f?.id });
      pushEvent(m, side, "foul_won", { player: me.name, playerId: me.id });
      add(m, r.pen ? 0.45 : 0.12);
      if (r.card && f && m[opp].onPitch.some((p) => p.id === f.id)) bookPlayer(m, opp, f, false);
      if (r.pen) {
        if (h.duties.pens) {
          pushEvent(m, side, "penalty", { player: me.name, playerId: me.id });
          h.queue.push({ kind: "penalty", side });
        } else if (m[opp].onPitch.length && m[side].onPitch.length > 1) {
          const n = out("win", "Penalty!", `PENALTY! ${me.name} is brought down by ${f?.name}!`, "penalty");
          resolvePenalty(m, side);
          return n;
        }
        maybeHurt(m, 0.01);
        return out("win", "Penalty!", `PENALTY! ${me.name} is brought down by ${f?.name}!`, "penalty");
      }
      if (r.spot && r.spot.u > 72 && Math.abs(r.spot.v - 34) < 24 && h.duties.fks) h.queue.push({ kind: "freekick", side, loc: { u: clamp(r.spot.u, 74, 86), v: r.spot.v } });
      maybeHurt(m, 0.012);
      return out("win", "Free kick", `${me.name} is fouled by ${f?.name}${r.card ? ", who goes in the book" : ""}.`, r.card ? "card" : "info");
    }
    case "won": {
      const mineWon = r.hero !== false;
      if (mineWon) {
        st.won++;
        add(m, 0.32);
        pushEvent(m, side, as.interceptions && !as.tackles ? "interception" : "tackle_won", { player: me.name, playerId: me.id });
        pushEvent(m, side, "ball_recovery", { player: me.name, playerId: me.id });
        if (r.out) return out("win", "Won it, kept it!", `${me.name} wins the ball for ${m[side].name} and plays it out of trouble.`, "info");
        return out("win", as.interceptions && !as.tackles ? "Read it!" : "Won it!", `${me.name} wins the ball back for ${m[side].name}.`, "info");
      }
      add(m, 0.08);
      return out("win", "Danger over", `${m[side].name} win it back.`, "info");
    }
    case "foulBy": {
      const v = nameOf(m, r.on);
      st.fouls++;
      m.stats.fouls[i]++;
      add(m, -0.12);
      pushEvent(m, side, "foul", { player: me.name, playerId: me.id });
      if (v) pushEvent(m, opp, "foul_won", { player: v.name, playerId: v.id });
      const c = r.card && !(h.perks.includes("cleansheet") && h.rng() < 0.5) ? booked(r.card === "red") : null;
      const note = out("bad", c === "yellow" ? "Yellow card" : c ? "Sent off!" : r.pen ? "Penalty given away" : "Foul", r.pen ? `PENALTY! ${me.name} brings down ${v?.name || "his man"}!` : `${me.name} fouls ${v?.name || "his man"}${c === "yellow" ? " and is booked" : c ? " and is SENT OFF" : ""}.`, c && c !== "yellow" ? "red" : c ? "card" : r.pen ? "penalty" : "info");
      if (r.pen) {
        add(m, -0.6);
        const gBefore = m.score[opp];
        resolvePenalty(m, opp);
        if (m.score[opp] > gBefore) note.after = "goal";
      }
      return note;
    }
    case "conceded": {
      const scorer = by || shooter || m[opp].onPitch.find((p) => p.position === "FWD") || m[opp].onPitch[0];
      // (somebody made it, more often than not)
      const how = ch.kind === "keeperPen" ? "penalty" : r.how || "open", mates = field(m, opp).filter((p) => p.id !== scorer?.id);
      scoreGoal(m, opp, scorer, keeping && how !== "penalty" && how !== "free_kick" && !r.loose && mates.length && h.rng() < (ch.kind === "keeperCross" || ch.kind === "keeperCorner" ? 0.95 : 0.72) ? drawn(h.rng, mates, makesW) : null, how);
      m.stats.xg[j] += ch.kind === "keeperPen" ? 0.76 : 0.35;
      if (h.kind === "GK") (st.conceded++, add(m, ch.kind === "keeperPen" ? -0.1 : ch.kind === "keeperOne" ? -0.18 : -0.3));
      else (st.errors++, add(m, -0.3));
      return out("bad", "Goal against", `GOAL! ${scorer?.name} scores for ${m[opp].name}.`, "goal", opp);
    }
    case "save": {
      m.stats.shots[j]++;
      m.stats.shotsOnTarget[j]++;
      m.stats.saves[i]++;
      m.stats.xg[j] += ch.kind === "keeperPen" ? 0.76 : 0.25;
      const who = shooter || m[opp].onPitch.find((p) => p.position === "FWD"), keeper = h.kind === "GK" ? me : gkOf(m, side);
      pushEvent(m, opp, "shot_on_target", { player: who?.name, playerId: who?.id, ...(ch.kind === "keeperPen" ? { penalty: true } : {}) });
      if (ch.kind === "keeperPen") pushEvent(m, opp, "penalty_missed", { player: who?.name, playerId: who?.id, saved: true });
      if (keeper) pushEvent(m, side, "save", { player: keeper.name, playerId: keeper.id, ...(ch.kind === "keeperPen" ? { penaltySave: true } : {}) });
      if (h.kind === "GK") {
        st.saves++;
        if (ch.kind === "keeperPen") st.penSaves++;
        add(m, ch.kind === "keeperPen" ? 1.1 : ch.kind === "keeperOne" ? 0.42 : 0.3);
        return out("win", ch.kind === "keeperPen" ? "PENALTY SAVED!" : r.held ? "Held!" : "What a save!", `${me.name} ${ch.kind === "keeperPen" ? "saves the penalty! Incredible!" : `denies ${who?.name || "the striker"}!`}`);
      }
      add(m, 0.02);
      return out("near", "Saved", `${keeper?.name || "The keeper"} bails ${me.name} out.`, "chance", opp);
    }
    case "wideThem": {
      m.stats.shots[j]++;
      m.stats.xg[j] += ch.kind === "keeperPen" ? 0.76 : 0.15;
      const who = shooter || m[opp].onPitch.find((p) => p.position === "FWD");
      pushEvent(m, opp, "shot_off_target", { player: who?.name, playerId: who?.id });
      if (ch.kind === "keeperPen") pushEvent(m, opp, "penalty_missed", { player: who?.name, playerId: who?.id });
      add(m, 0.1);
      return out("win", "Off target", `${who?.name || "The striker"} fires wide with ${me.name} closing.`, "chance", opp);
    }
    case "held":
      add(m, 0.1);
      return out("win", "Kept them out", `${me.name} holds them up and the danger passes.`, "info");
    case "lost":
      add(m, -0.1);
      st.lost++;
      st.wasted += ["through", "box"].includes(ch.kind) ? 1 : 0;
      return out("miss", "Lost it", `${me.name} loses the ball${by ? ` to ${by.name}` : ""}.`, "info");
    default:
      add(m, as.passesOk ? 0.02 : -0.04);
      return out("miss", dead ? "Cleared" : "Chance gone", dead ? `${m[opp].name} clear ${me.name}'s delivery.` : `The move breaks down.`, "info");
  }
}

/** Is this kick of the shootout his: to take, or to face in goal? (mo: a shootout_kick moment) */
export const kickIsHis = (m, mo) => mo?.kind === "shootout_kick" && m.hero.on && (mo.players?.taker === m.hero.id || (m.hero.kind === "GK" && mo.players?.gk === m.hero.id));
/** … and here it is to play. Shootouts are always at the same end (engine/choreographer.js SHOOTOUT_SPOT). */
export const shootoutArcade = (m, mo) => {
  const mine = mo.players.taker === m.hero.id;
  return arcadeFor(m, { kind: mine ? "penalty" : "keeperPen" }, { shootout: true, dir: mine ? 1 : -1, takerId: mo.players.taker });
};
/** What it came to; the rest of the shootout is decided again if it isn't what the engine had. */
export function settleKick(m, mo, A) {
  const mine = mo.players.taker === m.hero.id, r = A.result || {}, scored = mine ? r.type === "goal" : r.type === "conceded", saved = ["saved", "save", "claimed"].includes(r.type);
  retakeKick(m, mo.n, { scored, saved, dive: Math.sign((A.ball?.v || 34) - 34) || 1 });
  const note = mine ? (scored ? { tone: "goal", title: "SCORED!", text: "" } : { tone: "bad", title: saved ? "Saved" : "Missed", text: "" }) : scored ? { tone: "bad", title: "Scored", text: "" } : { tone: "win", title: saved ? "SAVED!" : "MISSED!", text: "" };
  const points = mine ? (scored ? 0.25 : -0.3) : scored ? 0 : 0.5;
  m.hero.points += points;
  m.hero.history.push({ ...note, points, text: mine ? (scored ? "Scores his kick in the shootout." : "His kick in the shootout doesn't go in.") : scored ? "Beaten in the shootout." : "Keeps one out in the shootout!", kind: "shootout", type: r.type, minute: m.minute });
  return note;
}

/** Played by itself (simulated matches and "let it play"): the same chance with the computer on the stick. */
export function autoChance(m) {
  const h = m.hero, ch = h.chance, a = h.attrs, q = (k) => (a[k] || 55) / 100;
  if (!ch) return null;
  // Set pieces have no defender to beat: odds from his ability rather than a perfect aim
  const quick = (type, o = {}) => settleChance(m, { result: { type, ...o }, stats: { shots: ["corner", "keeperPen"].includes(ch.kind) ? 0 : 1, passesOk: 0, distance: 0 } });
  const u = h.rng(), boost = h.perks.includes("deadball") ? 0.05 : 0;
  if (ch.kind === "penalty") return quick(u < 0.62 + q("setPieces") * 0.12 + q("composure") * 0.1 + boost + (h.perks.includes("nerveless") ? 0.07 : 0) ? "goal" : u < 0.94 ? "saved" : "wide", { by: h.id, shooter: h.id, how: "penalty" });
  if (ch.kind === "freekick") {
    const g = 0.02 + Math.max(0, q("setPieces") - 0.6) * 0.22 + boost * 0.6;
    return quick(u < g ? "goal" : u < g + 0.27 ? "saved" : u < g + 0.52 ? "blocked" : "wide", { by: h.id, shooter: h.id, how: "free_kick", D: 24 });
  }
  if (ch.kind === "corner") {
    const mates = m[h.side].onPitch.filter((p) => p.id !== h.id && p.position !== "GK"), t = mates[Math.floor(h.rng() * mates.length)], g = 0.05 + q("crossing") * 0.06 + boost;
    return quick(u < g ? "goal" : u < g + 0.12 ? "saved" : u < g + 0.28 ? "wide" : "cleared", { by: u < g ? t?.id : undefined, assist: h.id, shooter: t?.id, how: "header" });
  }
  if (ch.kind === "keeperPen") return quick(u < 0.8 - q("reflexes") * 0.1 - (h.perks.includes("spotreader") ? 0.1 : 0) ? "conceded" : u < 0.94 ? "save" : "wideThem");
  const A = arcadeFor(m);
  let n = 0;
  while (!arcadeDone(A) && n++ < 900) {
    stepArcade(A, 1 / 30, botInput(A));
    A.log.length = 0;
  }
  return settleChance(m, A);
}

/** What his rating is made of: 6.2 to begin with, and the rest. */
export function ratingParts(m) {
  const h = m.hero, us = m.score[h.side], them = m.score[other(h.side)], mins = minutesOf(m), share = clamp(mins / 60, 0.25, 1);
  if (!mins && !h.on) return null;
  return {
    start: 6.2, simple: h.background * share, moments: h.points, score: (us > them ? 0.3 : us < them ? -0.3 : 0) * share,
    back: ["GK", "CB", "FB", "CDM"].includes(h.kind) ? (them === 0 && mins >= 60 ? 0.65 : 0) - Math.max(0, them - 1) * 0.16 * share : 0,
    level: clamp((h.overall - avgOf(m[other(h.side)].onPitch)) / 45, -0.4, 0.4),
  };
}
/** His rating so far. */
export function heroRating(m) {
  const p = ratingParts(m);
  return p && Math.round(clamp(p.start + p.simple + p.moments + p.score + p.back + p.level, 3, 10) * 10) / 10;
}
export function minutesOf(m) {
  const h = m.hero;
  if (h.onAt == null) return 0;
  return Math.max(1, Math.min(h.offAt ?? m.minute, 120) - h.onAt);
}

/** Everything after the whistle: the result for FINALIZE_MATCHDAY and his own line. */
export function finishHero(m) {
  const h = m.hero, us = m.score[h.side], them = m.score[other(h.side)], rating = heroRating(m), minutes = minutesOf(m), played = h.onAt != null;
  // Goals against while he was on the pitch (a keeper who came on at half-time didn't let the first two in)
  const behind = m.events.filter((e) => e.type === "goal" && String(e.teamId) !== String(m[h.side].teamId) && played && e.minute >= h.onAt && (h.offAt == null || e.minute <= h.offAt)).length;
  const so = m.shootout, won = us > them || (so && us === them && (so[h.side]?.length ? false : (so[h.side] ?? 0) > (so[other(h.side)] ?? 0)));
  const ctx = { against: them, rating: rating || 0, won };
  const aims = h.aims.map((id) => MATCH_AIMS.find((a) => a.id === id)).filter(Boolean).map((a) => ({ id: a.id, xp: a.xp, done: played && !!a.done(h.stats, ctx) }));
  if (played && rating) m.heroRatings = { [h.id]: rating };
  // The best on the pitch? (against what the others did)
  const rivals = {};
  m.events.forEach((e) => {
    if (e.type === "goal") {
      if (e.playerId && e.playerId !== h.id) rivals[e.playerId] = (rivals[e.playerId] || 6.9) + 1;
      if (e.assistId && e.assistId !== h.id) rivals[e.assistId] = (rivals[e.assistId] || 6.8) + 0.7;
    }
  });
  const motm = played && rating >= 7.6 && rating >= Math.max(0, ...Object.values(rivals));
  return {
    result: buildMatchResult(m),
    hero: { matchId: m.matchId, slot: h.day.slot, why: h.day.why, rested: !!h.day.rested, started: h.started, played, minutes, rating, stats: { ...h.stats, against: Math.min(them, behind) }, aims, us, them, won, drew: us === them && !won, motm, big: h.big, side: h.side, energy: Math.round(m[h.side].fitness[h.id] ?? 100), hurt: !!h.hurt, history: h.history, opponent: m[other(h.side)].name, opponentId: m[other(h.side)].teamId },
  };
}

/** The whole match without playing it. */
export function simHero(m) {
  let n = 0;
  while (m.period !== "FT" && n++ < 600) {
    stepHero(m);
    if (m.hero.chance) autoChance(m);
  }
  return m;
}
/**
 * The training ground: his club against itself. One of these for every chance
 * of a drill (or a free kick about): { A, home, away, formations, roster }.
 */
export function trainingArcade(state, id, seed, go = 0) {
  const pc = state.pc, sheet = heroLineup(state, "start"), club = { ...myClub(state), formation: sheet.formation, savedLineup: sheet.savedLineup };
  const us = getMatchLineup(fullSide(club)).starters.filter(Boolean), have = new Set(us.map((p) => p.id));
  const others = fullSide({ id: "bibs", formation: "4-4-2", players: (club.players || []).filter((p) => !have.has(p.id) && !p.loanedOut && p.id !== pc.heroId).map((p) => ({ ...p, injured: 0, suspended: 0 })) });
  const them = getMatchLineup({ ...others, savedLineup: null }).starters.filter(Boolean);
  const mates = us.some((p) => p.id === pc.heroId) ? us : [...us.slice(0, 10), myPlayer(state)];
  const A = createDrill(id, { us: { players: mates, formation: sheet.formation }, them: { players: them, formation: "4-4-2" }, heroId: pc.heroId, hero: matchAttrs(state), perks: activePerks(pc), energy: myPlayer(state)?.fitness ?? 90, help: diff(state, "aim"), rivals: 0.95, dir: 1, usKey: "home", seed: seed >>> 0 }, go);
  return { A, home: mates, away: them, formations: { home: sheet.formation, away: "4-4-2" }, roster: Object.fromEntries([...mates, ...them].map((p) => [p.id, p])) };
}
export { getMatchLineup };
