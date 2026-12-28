/**
 * liveMatchEngine.js
 *
 * Incremental, minute-by-minute football match engine used by Match Day.
 *
 * Each call to stepMinute() advances the clock one minute and appends:
 *   • events      – legacy-format stat events (goal, save, corner, foul, …)
 *                   consumed by processAIMatchStats / ratings / stats screens
 *   • moments     – visual beats (kickoff, buildup, attack, corner, free kick,
 *                   penalty, throw-in, foul/card, substitution, injury,
 *                   offside, goal kick, half/full time) for the choreographer
 *   • commentary  – human-readable feed
 *
 * A knockout match (match.isCup without noShootout) still level at full time
 * — on aggregate for a second leg (match.firstLeg) — goes to penalties: the
 * shootout is decided at the final whistle (engine/shootout.js), stored as
 * m.shootout and played out as shootout_* moments after the fulltime one.
 *
 * The manager can change mentality and make substitutions between minutes.
 *
 * Conditions (utils/matchConditions.js, createLiveMatch({ conditions })): the
 * weather and the light shape the game — rate multipliers on goals, shots,
 * fouls, offsides, corners and injuries, faster-draining legs in heat and on
 * a heavy pitch, keepers spilling shots in the wet, slips giving the ball
 * away, fewer long shots in fog, strength counting for more than technique
 * on a heavy pitch, the gap between the sides squeezed in snow, and a louder
 * home crowd under the lights. Without conditions nothing changes.
 * Goal expectancy mirrors simulateMatch() so live and instant results share
 * the same balance (85 vs 60 is a rout, 80 vs 75 a clear edge).
 */

import { getFormationSlots, autoPickXI, positionRating } from "../utils/formations";
import { getBadgeMatchBonus } from "../utils/badgeSystem";
import { teamTactics, tacticEffects, aiAdjust, aiInitialTactics, MENTALITY_BY_ID } from "../utils/tactics";
import {
  FITNESS_FLOOR,
  perMinuteDrain,
  mentalityDrain,
  intensityDrain,
  fatiguePenalty,
  injuryRiskMult,
} from "../utils/fitness";
import { runMatchPlan, sanitizeRules } from "../utils/matchPlan";
import { penaltyTaker, penaltyConversion } from "./matchEvents";
import { minutePressure } from "./momentum";
import { playShootout, shootoutOrder, kickLine } from "./shootout";
import { effectsOf, WEATHERS } from "../utils/matchConditions";
import { isNeutral } from "../utils/venues";

// ── RNG ──────────────────────────────────────────────────────────────────────
export function makeRng(seed) {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const POS_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const other = (side) => (side === "home" ? "away" : "home");
const idxOf = (side) => (side === "home" ? 0 : 1);

// ── Lineups ─────────────────────────────────────────────────────────────────
/** Clone a player into a formation slot: the engine sees his role rating. */
export function assignSlot(p, slot) {
  const natural = { ...p, position: p.naturalPosition || p.position, overall: p.baseOverall ?? p.overall };
  return {
    ...p,
    naturalPosition: natural.position,
    baseOverall: natural.overall,
    position: slot.group,
    role: slot.role,
    slotId: slot.id,
    overall: positionRating(natural, slot.role),
  };
}

export function getMatchLineup(team) {
  if (!team?.players?.length) return { starters: [], bench: [], formation: "4-4-2" };
  const available = team.players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  const formation = team.savedLineup?.formation || team.formation || "4-4-2";
  const slots = getFormationSlots(formation);
  let entries = slots.map((slot) => ({ slot, player: null }));
  const saved = team.savedLineup;
  const used = new Set();
  if (saved && Array.isArray(saved.slots) && saved.formation === formation) {
    saved.slots.forEach((sl, i) => {
      const p = available.find((x) => x.id === sl?.playerId);
      if (p && entries[i] && !used.has(p.id)) {
        entries[i].player = p;
        used.add(p.id);
      }
    });
  } else if (saved?.starting11 && typeof saved.starting11 === "object") {
    // Legacy saves: a set of 11 ids — place them in their best slots
    const ids = new Set(Object.values(saved.starting11));
    const chosen = available.filter((p) => ids.has(p.id));
    autoPickXI(chosen, formation).forEach((e, i) => {
      if (e.player) {
        entries[i].player = e.player;
        used.add(e.player.id);
      }
    });
  } else {
    // Auto-pick rests exhausted players when the squad has cover for them
    const fresh = available.filter((p) => (p.fitness ?? 100) >= 62);
    const pool = fresh.length >= 14 && fresh.some((p) => p.position === "GK") ? fresh : available;
    entries = autoPickXI(pool, formation);
    entries.forEach((e) => e.player && used.add(e.player.id));
  }
  // Fill any gaps with the best remaining player for that role
  entries.forEach((e) => {
    if (e.player) return;
    let best = null;
    let bs = -1;
    for (const p of available) {
      if (used.has(p.id)) continue;
      const sc = positionRating(p, e.slot.role);
      if (sc > bs) {
        bs = sc;
        best = p;
      }
    }
    if (best) {
      e.player = best;
      used.add(best.id);
    }
  });
  const starters = entries.filter((e) => e.player).map((e) => assignSlot(e.player, e.slot));

  const savedSubs = saved?.substitutes || [];
  let bench = savedSubs.map((id) => available.find((p) => p.id === id)).filter((p) => p && !used.has(p.id));
  if (bench.length < 7) {
    const rest = available
      .filter((p) => !used.has(p.id) && !bench.some((b) => b.id === p.id))
      .sort((a, b) => b.overall - a.overall);
    bench = [...bench, ...rest];
  }
  return { starters, bench: bench.slice(0, 9), formation };
}

// ── Player picking ───────────────────────────────────────────────────────────
function weighted(rng, arr, fn) {
  if (!arr || !arr.length) return null;
  const w = arr.map((p) => Math.max(0.01, fn(p)));
  const total = w.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < arr.length; i++) {
    r -= w[i];
    if (r <= 0) return arr[i];
  }
  return arr[arr.length - 1];
}

const posMul = (p, m) => m[p.position] ?? 1;
const scorerW = (p) =>
  (Math.pow((p.overall || 50) / 50, 2.2) * 22 +
    (p.shooting || 50) * 0.35 +
    (p.pace || 50) * 0.15) *
  posMul(p, { FWD: 3, MID: 1.5, DEF: 0.4, GK: 0.02 });
const headerW = (p) =>
  ((p.physical || 50) * 0.6 + (p.heightCm || 180) * 0.3) *
  posMul(p, { FWD: 2, DEF: 1.8, MID: 0.8, GK: 0.01 });
const assistW = (p) =>
  (Math.pow((p.overall || 50) / 50, 1.8) * 16 +
    (p.passing || 50) * 0.35 +
    (p.dribbling || 50) * 0.2) *
  posMul(p, { MID: 2.5, FWD: 1.8, DEF: 0.6, GK: 0.02 });
const defW = (p) =>
  ((p.defending || 50) * 0.5 + (p.physical || 50) * 0.3) *
  posMul(p, { DEF: 3, MID: 1.5, FWD: 0.4, GK: 0.02 });

// Corners: crossers and curlers — wide men and midfielders, rarely a centre-back
const cornerW = (p) =>
  ((p.detailedAttrs?.attacking_crossing || p.passing || 50) * 0.6 +
    (p.detailedAttrs?.skill_curve || p.passing || 50) * 0.4) *
  posMul(p, { MID: 1, FWD: 0.96, DEF: 0.86, GK: 0 });

const pickLine = (rng, lines) => lines[Math.floor(rng() * lines.length)];

// ── Engine state ─────────────────────────────────────────────────────────────
export function createLiveMatch({
  match,
  homeTeam,
  awayTeam,
  playerTeamId,
  boosts = {},
  homeEdge = 0,
  seed,
  conditions = null,
  // How well a computer side plans for the manager (difficulty.js): 1 = as ever;
  // 2-3 pick the set-up that suits them best against his and react more often
  aiSkill = 1,
}) {
  const rng = makeRng(seed ?? Date.now());
  const mkSide = (team, key) => {
    const { starters, bench, formation } = getMatchLineup(team);
    const fitness = {};
    // Players start at the condition they carried into the match (fitness.js)
    const fatigueLoad = {};
    [...starters, ...bench].forEach((p) => {
      fitness[p.id] = clamp(p.fitness ?? 100, FITNESS_FLOOR, 100);
      fatigueLoad[p.id] = p.fatigue || 0;
    });
    return {
      key,
      teamId: team.id,
      name: team.name || team.displayName,
      shortName:
        team.shortName || (team.name || "").slice(0, 3).toUpperCase(),
      formation,
      tactics: team.id === playerTeamId ? teamTactics(team) : null,
      familiarity: team.tacticFamiliarity?.[formation] ?? (team.id === playerTeamId ? 60 : 70),
      mentality: team.mentality || "neutral",
      intensity: team.intensity ?? 50,
      autoSub: team.id === playerTeamId ? team.autoSub !== false : true,
      isUser: team.id === playerTeamId,
      onPitch: starters,
      bench,
      used: [],
      subsUsed: 0,
      maxSubs: 5,
      sentOff: [],
      yellows: {},
      fitness,
      fatigueLoad,
      injured: [],
      captain: team.captain,
      penaltyTaker: team.penaltyTaker,
      cornerTaker: team.cornerTaker,
      freeKickTaker: team.freeKickTaker,
      strengthBoost: boosts[key]?.strength || 0,
      injuryMult: boosts[key]?.injuryMult ?? 1,
      // Fitness coach etc.: < 1 means the legs last longer
      drainMult: boosts[key]?.drainMult ?? 1,
      lineupIds: starters.map((p) => p.id),
      // The manager's conditional instructions (Tactics → Conditions)
      matchPlan:
        team.id === playerTeamId
          ? { rules: sanitizeRules(team.matchTriggers), presets: team.customPresets || [], familiarity: team.tacticFamiliarity || {}, state: {} }
          : null,
    };
  };

  const home = mkSide(homeTeam, "home");
  const away = mkSide(awayTeam, "away");
  // CPU managers pick tactics from the strength gap
  const avg = (side) => side.onPitch.reduce((t, p) => t + (p.overall || 60), 0) / Math.max(1, side.onPitch.length);
  for (const [side, opp] of [[home, away], [away, home]]) {
    if (!side.tactics) side.tactics = aiInitialTactics(avg(side) - avg(opp), Math.floor(rng() * 1000));
    side.mentality = side.tactics.mentality;
  }
  const m = {
    matchId: match.id,
    week: match.week,
    aiSkill,
    // Level at full time → penalties (cup ties, tournament knockouts, a second leg level on aggregate)
    knockout: !!(match?.isCup && !match?.noShootout && !match?.isFriendly),
    // Extra time first, where the competition has it (utils/extraTime.js)
    extraTime: !!(match?.isCup && match?.extraTime && !match?.isFriendly),
    aet: false,
    firstLeg: match?.firstLeg || null,
    shootout: null,
    rng,
    minute: 0,
    period: "PRE", // PRE | 1H | HT | 2H | (ETB | ET1 | ET2) | FT
    stoppage: {
      first: 1 + Math.floor(rng() * 4),
      second: 2 + Math.floor(rng() * 5),
    },
    score: { home: 0, away: 0 },
    home,
    away,
    // Weather and light (utils/matchConditions.js): null = a neutral day
    conditions: conditions ? { weather: conditions.weather, phase: conditions.phase, temp: conditions.temp, kickoff: conditions.kickoff, roofClosed: !!conditions.roofClosed, ...(conditions.neutral ? { neutral: true } : {}), ...(conditions.place ? { place: conditions.place } : {}) } : null,
    wx: effectsOf(conditions),
    // (on neutral ground nobody is at home)
    homeEdge: isNeutral(match) ? 0 : 1.5 + homeEdge + (conditions ? effectsOf(conditions).homeEdge : 0),
    possession: { home: 0, away: 0 },
    stats: {
      shots: [0, 0],
      shotsOnTarget: [0, 0],
      corners: [0, 0],
      fouls: [0, 0],
      yellowCards: [0, 0],
      redCards: [0, 0],
      offsides: [0, 0],
      saves: [0, 0],
      xg: [0, 0],
    },
    momentum: 0, // -100 (away) .. +100 (home)
    momentumHistory: [],
    events: [],
    moments: [],
    commentary: [],
  };
  if (aiSkill >= 2 && playerTeamId != null) planForUser(m, aiSkill);
  return m;
}

/** A clever computer side tries a few set-ups against the manager's and keeps the one it does best with. */
function planForUser(m, skill) {
  const side = m.home.isUser ? "away" : m.away.isUser ? "home" : null;
  if (!side) return;
  const base = m[side].tactics;
  const value = () => {
    const o = estimateOdds(m);
    return (side === "home" ? o.home - o.away : o.away - o.home);
  };
  const ideas = [
    { mentality: "positive", pressing: 3, line: 3, tempo: 3 },
    { mentality: "cautious", pressing: 2, counter: true, line: 1 },
    { mentality: "offensive", pressing: 3, line: 2, tempo: 3 },
    { mentality: "neutral", pressing: 3, line: 2, counter: false },
    { mentality: "neutral", pressing: 2, width: 3, line: 2 },
  ].slice(0, skill >= 3 ? 5 : 2);
  let best = base;
  let top = value();
  for (const idea of ideas) {
    m[side].tactics = { ...base, ...idea };
    m[side].mentality = m[side].tactics.mentality;
    const v = value();
    if (v > top + 0.005) {
      top = v;
      best = m[side].tactics;
    }
  }
  m[side].tactics = best;
  m[side].mentality = best.mentality;
}

// ── Strength ─────────────────────────────────────────────────────────────────
export function sideQuality(m, side) {
  const s = m[side];
  if (!s.onPitch.length) return 40;
  let total = 0;
  const phys = m.wx?.physical || 0;
  for (const p of s.onPitch) {
    const fit = s.fitness[p.id] ?? 100;
    const fatigue = fatiguePenalty(fit, p.overall || 60);
    // Morale: a happy dressing room plays above itself, an unhappy one below
    const moraleEffect = clamp(((p.morale ?? 75) - 75) * 0.045, -2, 1.2);
    // A heavy pitch: strength counts for more, a delicate touch for less
    const pitchEffect = phys && p.position !== "GK" ? clamp(((p.physical ?? 65) - ((p.passing ?? 65) + (p.dribbling ?? 65)) / 2) * phys, -2.5, 2.5) : 0;
    total += (p.overall || 60) - fatigue + getBadgeMatchBonus(p) + moraleEffect + pitchEffect;
  }
  let q = total / s.onPitch.length;
  q -= (11 - s.onPitch.length) * 4.5;
  q += s.strengthBoost;
  q += clamp(((s.familiarity ?? 60) - 60) / 20, -3, 2);
  if (side === "home") q += m.homeEdge;
  // Snow, standing water, fog: the conditions squeeze the gap between the sides
  if (m.wx?.leveller) q = 68 + (q - 68) * (1 - m.wx.leveller);
  return clamp(q, 35, 99);
}

/** Tactical multipliers for a side this minute. */
export function sideEffects(m, side) {
  const s = m[side];
  const o = m[other(side)];
  const fwd = o.onPitch.filter((p) => p.position === "FWD");
  const oppPace = fwd.length ? fwd.reduce((t, p) => t + (p.pace || 60), 0) / fwd.length : 65;
  const aerial = s.onPitch.filter((p) => p.position !== "GK");
  const tall = aerial.length ? aerial.reduce((t, p) => t + (p.heightCm || 180), 0) / aerial.length : 180;
  return tacticEffects(s.tactics || teamTactics({ mentality: s.mentality }), {
    oppTactics: o.tactics,
    oppPace,
    leading: m.score[side] > m.score[other(side)],
    minute: m.minute,
    tallSquad: tall >= 183.5,
  });
}

export function computeRates(m) {
  const qh = sideQuality(m, "home");
  const qa = sideQuality(m, "away");
  const diff = qh - qa;
  const gap = Math.abs(diff);
  const base = 2.45 + Math.pow(gap / 8, 1.75) * 0.42;
  const homeShare = clamp(0.5 + Math.tanh(diff / 13) * 0.42, 0.08, 0.92);
  const eh = sideEffects(m, "home");
  const ea = sideEffects(m, "away");
  const xgHome = base * homeShare * eh.attack * ea.concede * ea.oppAttack;
  const xgAway = base * (1 - homeShare) * ea.attack * eh.concede * eh.oppAttack;
  const possHome = clamp(0.5 + Math.tanh(diff / 11) * 0.3 + eh.poss - ea.poss, 0.2, 0.8);
  return { qh, qa, xgHome, xgAway, possHome, eh, ea };
}

/** Win / draw / loss probabilities for the pre-match screen. */
export function estimateOdds(m, samples = 400) {
  const r = computeRates(m);
  const pois = (lam) => {
    const out = [];
    let p = Math.exp(-lam);
    for (let k = 0; k <= 8; k++) {
      out.push(p);
      p *= lam / (k + 1);
    }
    return out;
  };
  const ph = pois(r.xgHome);
  const pa = pois(r.xgAway);
  let home = 0,
    draw = 0,
    away = 0;
  for (let i = 0; i < ph.length; i++)
    for (let j = 0; j < pa.length; j++) {
      const p = ph[i] * pa[j];
      if (i > j) home += p;
      else if (i === j) draw += p;
      else away += p;
    }
  const t = home + draw + away || 1;
  return { home: home / t, draw: draw / t, away: away / t, xgHome: r.xgHome, xgAway: r.xgAway };
}

const ATTACKING = ["positive", "offensive", "all_out"];
/**
 * Why a mentality moves the odds the "wrong" way, for the pre-match screen.
 * Going forward raises both sides' expected goals (you also leave more space
 * behind), so against a stronger side an open game suits them and your win
 * chance can fall; and a side set up to counter-attack gets more joy when you
 * commit men forward. Compares the chosen mentality with Balanced:
 * { win, loss, balWin, balLoss, reason: "counter"|"stronger"|"cagey", text } or null
 * when nothing needs explaining (the change is small or goes the expected way).
 */
export function mentalityOddsNote(m, side) {
  const s = m?.[side];
  const ment = s?.tactics?.mentality || s?.mentality || "neutral";
  if (!s || ment === "neutral") return null;
  const opp = m[other(side)];
  const pick = (o) => (side === "home" ? { win: o.home, loss: o.away } : { win: o.away, loss: o.home });
  const now = pick(estimateOdds(m));
  const bal = pick(estimateOdds({ ...m, [side]: { ...s, mentality: "neutral", tactics: { ...(s.tactics || {}), mentality: "neutral" } } }));
  const attacking = ATTACKING.includes(ment);
  const pct = (x) => Math.round(x * 100);
  if (attacking && pct(now.win) < pct(bal.win)) {
    const counter = !!opp?.tactics?.counter;
    const q = computeRates(m);
    const stronger = (side === "home" ? q.qa - q.qh : q.qh - q.qa) > 1;
    const reason = counter ? "counter" : stronger ? "stronger" : "open";
    const text = counter
      ? `They're set up to counter-attack: commit men forward and they'll hit us on the break. Our chance of winning drops (${pct(bal.win)}% → ${pct(now.win)}%) as theirs goes up.`
      : stronger
        ? `They're the stronger side, and an open game suits them more than us: we'd create more, but they'd score more. Winning drops ${pct(bal.win)}% → ${pct(now.win)}%.`
        : `Going all-in leaves as much space behind as it creates in front. Winning drops ${pct(bal.win)}% → ${pct(now.win)}%.`;
    return { win: now.win, loss: now.loss, balWin: bal.win, balLoss: bal.loss, reason, text };
  }
  if (!attacking && pct(now.loss) > pct(bal.loss)) {
    return { win: now.win, loss: now.loss, balWin: bal.win, balLoss: bal.loss, reason: "cagey", text: `Sitting back hands them the ball and the initiative: losing goes ${pct(bal.loss)}% → ${pct(now.loss)}%.` };
  }
  return null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
/** The minute each period ends on, before stoppage time. */
export const PERIOD_CAP = { "1H": 45, HT: 45, "2H": 90, ETB: 90, ET1: 105, ET2: 120 };
// Stoppage time is recorded as 45+N / 90+N so timelines sort correctly.
function stamp(m) {
  const cap = PERIOD_CAP[m.period] || 90;
  return m.minute > cap ? { minute: cap, added: m.minute - cap } : { minute: m.minute };
}

export function pushEvent(m, side, type, extra = {}) {
  const teamId = m[side].teamId;
  const ev = { ...stamp(m), type, team: teamId, teamId, ...extra };
  m.events.push(ev);
  return ev;
}

export function say(m, text, kind = "info", side = null) {
  m.commentary.push({ ...stamp(m), period: m.period, text, kind, side });
}

export function pushMoment(m, moment) {
  m.moments.push({
    id: m.moments.length,
    minute: m.minute,
    period: m.period,
    score: { ...m.score },
    ...moment,
  });
}

export function gkOf(m, side) {
  return (
    m[side].onPitch.find((p) => p.position === "GK") || m[side].onPitch[0]
  );
}

function outfield(m, side) {
  // (player career: the man you play has his own chances, playercareer/pcMatch.js)
  return m[side].onPitch.filter((p) => p.position !== "GK" && p.id !== m.heroId);
}

/** Average injury-risk multiplier of a side's outfielders (fitness + jadedness). */
export function sideInjuryRisk(m, side) {
  const s = m[side];
  const pool = s.onPitch.filter((p) => p.position !== "GK");
  if (!pool.length) return 1;
  let t = 0;
  for (const p of pool) t += injuryRiskMult(s.fitness[p.id], s.fatigueLoad?.[p.id]);
  return t / pool.length;
}

function preferredTaker(m, side, key, fallbackFn) {
  const s = m[side];
  const id = s[key];
  const p = id && s.onPitch.find((x) => x.id === id);
  if (p) return p;
  return [...outfield(m, side)].sort((a, b) => fallbackFn(b) - fallbackFn(a))[0];
}

// ── Manager actions ──────────────────────────────────────────────────────────
export function makeSubstitution(m, side, outId, inId, reason = "tactical") {
  const s = m[side];
  if (s.subsUsed >= s.maxSubs || m.period === "FT") return false;
  const outIdx = s.onPitch.findIndex((p) => p.id === outId);
  const inIdx = s.bench.findIndex((p) => p.id === inId);
  if (outIdx < 0 || inIdx < 0) return false;
  const outP = s.onPitch[outIdx];
  const inP = outP.role
    ? assignSlot(s.bench[inIdx], { group: outP.position, role: outP.role, id: outP.slotId })
    : s.bench[inIdx];
  s.onPitch = [...s.onPitch];
  s.onPitch[outIdx] = inP;
  s.bench = s.bench.filter((p) => p.id !== inId);
  s.used.push(outP);
  s.subsUsed++;
  if (s.fitness[inP.id] == null)
    s.fitness[inP.id] = clamp(inP.fitness ?? 100, FITNESS_FLOOR, 100);
  pushEvent(m, side, "substitution", {
    player: inP.name,
    playerId: inP.id,
    playerIn: inP.name,
    playerInId: inP.id,
    playerOut: outP.name,
    playerOutId: outP.id,
    reason,
  });
  say(
    m,
    `Substitution for ${s.name}: ${inP.name} replaces ${outP.name}.`,
    "sub",
    side,
  );
  pushMoment(m, {
    kind: "substitution",
    side,
    players: { out: outP.id, in: inP.id },
    outName: outP.name,
    inName: inP.name,
    reason,
  });
  return true;
}

const MENTALITY_LINE = {
  very_defensive: "park the bus",
  defensive: "sit deeper and protect the lead",
  cautious: "keep their shape and play it safe",
  neutral: "keep it balanced",
  positive: "push on and take the initiative",
  offensive: "throw bodies forward",
  all_out: "go all-out for a goal",
};

export function setMentality(m, side, mentality) {
  if (!MENTALITY_BY_ID[mentality] || m[side].mentality === mentality) return;
  m[side].mentality = mentality;
  m[side].tactics = { ...(m[side].tactics || {}), mentality };
  say(m, `${m[side].name} instruct their players to ${MENTALITY_LINE[mentality]}.`, "tactic", side);
}

// ── Touchline shouts (FM27-style) ──────────────────────────────────────────
export const SHOUTS = [
  { id: "encourage", label: "Encourage", icon: "happy" },
  { id: "demand", label: "Demand more", icon: "megaphone" },
  { id: "fire_up", label: "Fire up", icon: "flame" },
  { id: "calm", label: "Calm down", icon: "water" },
  { id: "focus", label: "Focus", icon: "eye" },
];

/**
 * A shout lifts (or deflates) the side for ~10 minutes depending on the
 * scoreline and the clock. Only one shout is active at a time.
 * @returns {{ delta, text }} the effect, for UI feedback
 */
export function applyShout(m, side, id) {
  const s = m[side];
  if (!s || m.period === "FT" || m.period === "PRE") return null;
  const diff = m.score[side] - m.score[other(side)];
  const late = m.minute >= 70;
  let delta;
  let text;
  switch (id) {
    case "encourage":
      delta = diff < 0 ? 0.9 : 0.5;
      text = diff < 0 ? "The players respond — heads are up." : "A nice lift for the players.";
      break;
    case "demand":
      delta = diff < 0 ? 1.3 : diff === 0 ? 0.7 : -0.4;
      text = diff > 0 ? "The players look confused — they're already winning." : "The players raise their intensity.";
      break;
    case "fire_up":
      delta = late && diff <= 0 ? 1.6 : 0.6;
      text = late && diff <= 0 ? "The players throw everything forward!" : "The players are fired up — but can they keep it up?";
      break;
    case "calm":
      delta = diff > 0 ? 0.9 : diff === 0 ? 0.3 : -0.5;
      text = diff < 0 ? "Calm? The players look frustrated with that message." : "The players settle and keep their shape.";
      break;
    case "focus":
    default:
      delta = late ? 0.9 : 0.4;
      text = late ? "Concentration levels rise for the final stretch." : "The players nod and refocus.";
      break;
  }
  if (s.shout) s.strengthBoost -= s.shout.delta;
  s.shout = { id, delta, until: m.minute + 10 };
  s.strengthBoost += delta;
  if (id === "fire_up") s.intensity = Math.min(100, (s.intensity ?? 50) + 10);
  const label = SHOUTS.find((x) => x.id === id)?.label || id;
  say(m, `${s.name}'s manager on the touchline: "${label}!" ${text}`, "tactic", side);
  return { delta, text };
}

function expireShouts(m) {
  for (const side of ["home", "away"]) {
    const s = m[side];
    if (s?.shout && m.minute >= s.shout.until) {
      s.strengthBoost -= s.shout.delta;
      if (s.shout.id === "fire_up") s.intensity = Math.max(0, (s.intensity ?? 60) - 10);
      s.shout = null;
    }
  }
}

/** Change one or more team instructions mid-match. */
export function setTactics(m, side, patch) {
  const s = m[side];
  const before = s.tactics || teamTactics({ mentality: s.mentality });
  s.tactics = { ...before, ...patch };
  if (patch.mentality && patch.mentality !== before.mentality) {
    s.mentality = patch.mentality;
    say(m, `${s.name} instruct their players to ${MENTALITY_LINE[patch.mentality]}.`, "tactic", side);
  } else if (Object.keys(patch).some((k) => patch[k] !== before[k])) {
    // changing shape mid-game costs a little cohesion
    s.familiarity = Math.max(30, (s.familiarity ?? 60) - 1.5);
    say(m, `${s.name} tweak their instructions from the touchline.`, "tactic", side);
  }
}

/**
 * Reshape a side mid-match: the players on the pitch are re-seated in their
 * best roles for the new formation (onPitch stays in slot order, which the
 * pitch renderer relies on). Familiarity follows the club's record with that
 * shape. Commentary is left to the caller.
 */
export function changeFormation(m, side, formation) {
  const s = m[side];
  if (!s || !formation || s.formation === formation || m.period === "FT") return false;
  if (!getFormationSlots(formation)?.length || !s.onPitch.length) return false;
  const byId = Object.fromEntries(s.onPitch.map((p) => [p.id, p]));
  const natural = s.onPitch.map((p) => ({
    ...p,
    position: p.naturalPosition || p.position,
    overall: p.baseOverall ?? p.overall,
    injured: 0,
    suspended: 0,
  }));
  const entries = autoPickXI(natural, formation).filter((e) => e.player);
  if (entries.length !== s.onPitch.length) return false;
  s.onPitch = entries.map((e) => assignSlot(byId[e.player.id], e.slot));
  s.formation = formation;
  const fam = s.matchPlan?.familiarity?.[formation];
  s.familiarity = Math.max(30, (fam ?? 45) - 1.5);
  return true;
}

function autoSubs(m, side) {
  const s = m[side];
  if (!s.autoSub || s.subsUsed >= s.maxSubs || !s.bench.length) return;
  const windows = [60, 68, 75, 82, 92, 106];
  if (!windows.includes(m.minute)) return;
  const count = s.isUser ? 1 : m.rng() < 0.7 ? (m.minute < 70 ? 2 : 1) : 0;
  for (let i = 0; i < count && s.subsUsed < s.maxSubs; i++) {
    const tired = outfield(m, side)
      .map((p) => ({ p, fit: s.fitness[p.id] ?? 100 }))
      .filter((c) => c.fit < 82)
      .sort((a, b) => a.fit - b.fit)[0]?.p;
    if (!tired) return;
    const repl =
      s.bench
        .filter((b) => b.position === tired.position)
        .sort((a, b) => b.overall - a.overall)[0] ||
      s.bench
        .filter((b) => b.position !== "GK")
        .sort((a, b) => b.overall - a.overall)[0];
    if (!repl) return;
    makeSubstitution(m, side, tired.id, repl.id, "fatigue");
  }
}

// ── Discipline ───────────────────────────────────────────────────────────────
const STRAIGHT_RED = 0.0022; // a foul
const SECOND_YELLOW = 0.4; // how much less likely a booked man's foul is to be booked again
function sendOff(m, side, player) {
  const s = m[side];
  s.onPitch = s.onPitch.filter((p) => p.id !== player.id);
  s.sentOff.push(player);
}

export function bookPlayer(m, side, player, straightRed = false) {
  const s = m[side];
  const idx = idxOf(side);
  if (straightRed) {
    pushEvent(m, side, "red_card", { player: player.name, playerId: player.id });
    m.stats.redCards[idx]++;
    sendOff(m, side, player);
    return "red";
  }
  s.yellows[player.id] = (s.yellows[player.id] || 0) + 1;
  pushEvent(m, side, "yellow_card", { player: player.name, playerId: player.id });
  m.stats.yellowCards[idx]++;
  if (s.yellows[player.id] >= 2) {
    pushEvent(m, side, "red_card", {
      player: player.name,
      playerId: player.id,
      secondYellow: true,
    });
    m.stats.redCards[idx]++;
    sendOff(m, side, player);
    return "second_yellow";
  }
  return "yellow";
}

// ── One minute of football ───────────────────────────────────────────────────
export function stepMinute(m) {
  if (m.period === "FT") return m;
  const rng = m.rng;
  expireShouts(m);

  if (m.period === "PRE") {
    m.period = "1H";
    m.minute = 0;
    const cl = conditionsLine(m);
    if (cl) say(m, cl, "info");
    say(m, `The referee blows the whistle and we're under way!`, "whistle");
    pushMoment(m, { kind: "kickoff", side: "home" });
    m.minute = 1;
    return m;
  }

  if (m.period === "HT") {
    m.period = "2H";
    m.minute = 46;
    say(m, `The second half is under way.`, "whistle");
    pushMoment(m, { kind: "kickoff", side: "away" });
    return m;
  }

  if (m.period === "ETB") {
    m.period = "ET1";
    m.minute = 91;
    say(m, `Extra time is under way.`, "whistle");
    pushMoment(m, { kind: "kickoff", side: "home" });
    return m;
  }

  const firstHalfEnd = 45 + m.stoppage.first;
  const secondHalfEnd = 90 + m.stoppage.second;

  // Fatigue (fitness.js): stamina, age, mentality, pressing/tempo, intensity
  // and the fitness coach all shape how fast legs go. All-out + gegenpress
  // empties a side in 90 minutes; what's left is what they carry home.
  for (const side of ["home", "away"]) {
    const s = m[side];
    const eff = sideEffects(m, side);
    const mult =
      mentalityDrain(s.mentality) * (eff.drain ?? 1) * intensityDrain(s.intensity) * (s.drainMult ?? 1) * (m.wx?.drain ?? 1);
    for (const p of s.onPitch) {
      s.fitness[p.id] = clamp((s.fitness[p.id] ?? 100) - perMinuteDrain(p, mult), FITNESS_FLOOR, 100);
    }
  }

  if (m.period === "2H" || m.aet) {
    autoSubs(m, "home");
    autoSubs(m, "away");
    if (([60, 70, 78, 85, 92, 106, 113].includes(m.minute) && !(m.aiSkill === 0 && m.minute < 78)) || (m.aiSkill >= 3 && m.minute > 60 && m.minute % 4 === 0)) {
      for (const side of ["home", "away"]) {
        const s = m[side];
        if (s.isUser) continue;
        const next = aiAdjust(s.tactics, {
          goalDiff: m.score[side] - m.score[other(side)],
          minute: m.minute,
          strengthGap: sideQuality(m, side) - sideQuality(m, other(side)),
        });
        if (next.mentality !== s.tactics.mentality) setMentality(m, side, next.mentality);
        s.tactics = { ...next, mentality: s.mentality };
      }
    }
  }

  const r = computeRates(m);
  const eff = { home: r.eh, away: r.ea };
  const eventsBefore = m.events.length;
  const possSide = rng() < r.possHome ? "home" : "away";
  m.possession[possSide]++;

  const xg = { home: r.xgHome, away: r.xgAway };
  const poss = { home: r.possHome, away: 1 - r.possHome };
  const table = [];
  const wx = m.wx || {};
  const w = (k) => wx[k] ?? 1;
  for (const side of ["home", "away"]) {
    const own = m.heroScale?.[side]; // (what's left once the hero's chances are taken out)
    table.push([side, "goal", ((xg[side] * w("goals")) / 92) * (own?.goal ?? 1)]);
    // ~0.3 penalties a match between the two sides (fouls in the box)
    table.push([side, "penalty", (0.075 + poss[side] * 0.15) / 92]);
    table.push([side, "shot", (((1.3 + xg[side] * 4.8) * w("shots")) / 92) * (own?.shot ?? 1)]);
    const os = other(side);
    table.push([side, "corner", ((1.8 + poss[side] * 5) * eff[side].corner * w("corners")) / 92]);
    table.push([side, "foul_on", (10.5 * eff[os].foulsCommitted * w("fouls")) / 92]);
    table.push([side, "offside", (1.9 * eff[os].oppOffside * w("offside")) / 92]);
    table.push([side, "injury", (0.12 * m[side].injuryMult * sideInjuryRisk(m, side) * w("injury")) / 92]);
  }
  let u = rng();
  let picked = null;
  for (const row of table) {
    if (u < row[2]) {
      picked = row;
      break;
    }
    u -= row[2];
  }

  if (picked) {
    const [side, kind] = picked;
    if (m.heroTakes?.(side, kind)) {
      // (a penalty or corner for the hero to take, or to face)
    } else if (kind === "goal") resolveGoalChance(m, side, rng() < 0.78 / Math.max(0.7, eff[side].cornerGoal) ? "open" : "corner");
    else if (kind === "penalty") resolvePenalty(m, side);
    else if (kind === "shot") resolveShot(m, side);
    else if (kind === "corner") resolveCorner(m, side, false);
    else if (kind === "foul_on") resolveFoul(m, side);
    else if (kind === "offside") resolveOffside(m, side);
    else if (kind === "injury") resolveInjury(m, side);
  } else {
    resolveOpenPlay(m, possSide);
    weatherAside(m);
  }
  // The manager's "if 1 down after 60'…" rules react to this minute's events
  runMatchPlan(m, { say, setFormation: changeFormation });

  // Momentum: the danger each side actually created this minute (shots,
  // corners, goals… — see momentum.js) plus who had the ball, decaying over
  // a few minutes. The report's chart is built from the same events.
  const pressure =
    minutePressure(m.events.slice(eventsBefore), m.home.teamId, m.away.teamId) + (possSide === "home" ? 0.07 : -0.07);
  m.momentumRaw = (m.momentumRaw || 0) * 0.78 + pressure;
  m.momentum = clamp(Math.round(Math.tanh(m.momentumRaw / 0.9) * 100), -100, 100);
  m.momentumHistory.push({ ...stamp(m), poss: possSide === "home" ? "h" : "a", value: m.momentum });

  if (m.period === "1H" && m.minute >= firstHalfEnd) {
    m.period = "HT";
    say(
      m,
      `Half time: ${m.home.name} ${m.score.home} - ${m.score.away} ${m.away.name}.`,
      "whistle",
    );
    pushMoment(m, { kind: "halftime" });
    m.minute = 45;
    return m;
  }
  if (m.period === "2H" && m.minute >= secondHalfEnd && needsExtraTime(m)) {
    say(m, `It's level after 90 minutes: ${m.home.name} ${m.score.home} - ${m.score.away} ${m.away.name}. We go to extra time.`, "whistle");
    pushMoment(m, { kind: "extratime" });
    m.period = "ETB";
    m.minute = 90;
    m.aet = true;
    m.stoppage = { ...m.stoppage, et1: Math.floor(rng() * 2), et2: 1 + Math.floor(rng() * 2) };
    // One more change each in extra time
    m.home.maxSubs++;
    m.away.maxSubs++;
    return m;
  }
  if (m.period === "ET1" && m.minute >= 105 + m.stoppage.et1) {
    say(m, `The teams change ends: ${m.home.name} ${m.score.home} - ${m.score.away} ${m.away.name}.`, "whistle");
    pushMoment(m, { kind: "etbreak" });
    m.period = "ET2";
    m.minute = 106;
    pushMoment(m, { kind: "kickoff", side: "away" });
    return m;
  }
  if (m.period === "ET2" ? m.minute >= 120 + m.stoppage.et2 : m.period === "2H" && m.minute >= secondHalfEnd) {
    m.period = "FT";
    say(
      m,
      `${m.aet ? "Full time after extra time!" : "Full time!"} ${m.home.name} ${m.score.home} - ${m.score.away} ${m.away.name}.`,
      "whistle",
    );
    pushMoment(m, { kind: "fulltime" });
    m.minute = m.aet ? 120 : 90;
    if (needsShootout(m)) runShootout(m);
    return m;
  }

  m.minute++;
  return m;
}

// ── Penalty shootout ─────────────────────────────────────────────────────────
/** Level on the night, or on aggregate in a second leg. */
function levelTie(m) {
  const leg = m.firstLeg || {};
  const h = m.score.home + (leg[String(m.home.teamId)] || 0);
  const a = m.score.away + (leg[String(m.away.teamId)] || 0);
  return h === a;
}

/** Level after 90 minutes in a competition with extra time. */
export const needsExtraTime = (m) => !!m?.extraTime && !m.aet && levelTie(m);

/** Level at the final whistle in a tie that must have a winner. */
export const needsShootout = (m) => !!m?.knockout && !m.shootout && levelTie(m);

/**
 * Decide the shootout with the players on the pitch at the end and queue it
 * for the live view: shootout_start (back out of the tunnel, line up), one
 * shootout_kick per kick, shootout_end (the winners to a corner). Each moment
 * carries the commentary it reveals (commentaryEnd).
 */
export function runShootout(m, given = null) {
  // The last minute's play and the whistle (this same step) reveal the
  // commentary up to here, not the shootout's
  for (const x of m.moments) if (x.commentaryEnd == null) x.commentaryEnd = m.commentary.length;
  const sideOf = (side) => {
    const s = m[side];
    const gk = gkOf(m, side);
    return {
      teamId: s.teamId,
      name: s.name,
      gk,
      order: shootoutOrder(s.onPitch, { designatedId: s.penaltyTaker, gkId: gk?.id, injured: s.injured }),
    };
  };
  const sides = { home: sideOf("home"), away: sideOf("away") };
  // (where the match stood, for retakeKick)
  m._soMark = { commentary: m.commentary.length, moments: m.moments.length, events: m.events.length };
  const so = playShootout(sides, m.rng, given?.first || null, given?.kicks || []);
  const kicks = so.kicks.map((k, i) => ({ ...k, n: i }));
  m.shootout = { home: so.home, away: so.away, first: so.first, kicks };
  const say2 = (text, kind = "info", side = null) => m.commentary.push({ minute: m.aet ? 120 : 90, period: "PENS", text, kind, side });
  say2(`It's going to penalties! ${m[so.first].name} will kick first.`, "whistle");
  const order = { home: sides.home.order.map((p) => p.id), away: sides.away.order.map((p) => p.id) };
  const gks = { home: sides.home.gk?.id ?? null, away: sides.away.gk?.id ?? null };
  pushMoment(m, { kind: "shootout_start", period: "PENS", first: so.first, order, gks, commentaryEnd: m.commentary.length });
  kicks.forEach((k, i) => {
    say2(kickLine(k), k.scored ? "goal" : "chance", k.side);
    pushMoment(m, {
      kind: "shootout_kick",
      period: "PENS",
      side: k.side,
      n: i,
      gks,
      order,
      players: { taker: k.playerId, gk: k.gkId },
      takerName: k.name,
      gkName: k.gkName,
      scored: k.scored,
      saved: k.saved,
      dive: k.dive,
      round: k.round,
      sd: k.sd,
      score: { ...k.score },
      prevTaker: i > 0 ? kicks[i - 1].playerId : null,
      commentaryEnd: m.commentary.length,
    });
  });
  const winner = so.winner;
  const win = m[winner];
  say2(`${win.name} win ${Math.max(so.home, so.away)}-${Math.min(so.home, so.away)} on penalties!`, "whistle", winner);
  pushMoment(m, {
    kind: "shootout_end",
    period: "PENS",
    side: winner,
    winnerName: win.name,
    gks,
    order,
    score: { home: so.home, away: so.away },
    prevTaker: kicks.length ? kicks[kicks.length - 1].playerId : null,
    commentaryEnd: m.commentary.length,
  });
  // The same record the finalizers read (cup.resolveShootout keeps it)
  m.events.push({ minute: 120, type: "penalty_shootout", team: win.teamId, teamId: win.teamId, home: so.home, away: so.away, first: so.first, kicks });
  return m.shootout;
}

/**
 * Kick number n of the shootout went another way than the one decided at the
 * whistle: somebody took it (or faced it) himself (playercareer/pcMatch.js).
 * What came before stands; the rest is decided again.
 */
export function retakeKick(m, n, { scored, saved = false, dive = 1 }) {
  const so = m.shootout, at = m._soMark;
  if (!so || !at || !so.kicks[n]) return so;
  if (!!so.kicks[n].scored === !!scored) return so;
  const kicks = [...so.kicks.slice(0, n), { scored, saved, dive }];
  m.commentary.length = at.commentary;
  m.moments.length = at.moments;
  m.events.length = at.events;
  m.shootout = null;
  return runShootout(m, { first: so.first, kicks });
}

// ── Resolvers ────────────────────────────────────────────────────────────────
function resolveOpenPlay(m, side) {
  const rng = m.rng;
  const opp = other(side);
  // A slip or a bad touch on a wet / snowy / windy day hands the ball over
  if (m.wx?.turnover && rng() < m.wx.turnover && outfield(m, side).length && outfield(m, opp).length) {
    const loser = weighted(rng, outfield(m, side), assistW);
    const winner = weighted(rng, outfield(m, opp), defW);
    pushEvent(m, opp, "ball_recovery", { player: winner.name, playerId: winner.id });
    pushMoment(m, { kind: "turnover", side, players: { winner: winner.id } });
    if (rng() < 0.45) say(m, slipLine(m, loser, winner), "info", opp);
    return;
  }
  const roll = rng();
  if (roll < 0.2 && outfield(m, opp).length) {
    const winner = weighted(rng, outfield(m, opp), defW);
    pushEvent(m, opp, rng() < 0.5 ? "tackle_won" : "interception", {
      player: winner.name,
      playerId: winner.id,
    });
    pushEvent(m, opp, "ball_recovery", { player: winner.name, playerId: winner.id });
    pushMoment(m, { kind: "turnover", side, players: { winner: winner.id } });
    if (rng() < 0.25)
      say(m, `${winner.name} wins the ball back for ${m[opp].name}.`, "info", opp);
    return;
  }
  if (roll < 0.4) {
    pushEvent(m, side, "throw_in", {});
    pushMoment(m, {
      kind: "throw_in",
      side,
      loc: { x: 18 + rng() * 72, y: rng() < 0.5 ? 0 : 68 },
    });
    return;
  }
  if (roll < 0.47) {
    const gk = gkOf(m, opp);
    pushMoment(m, { kind: "goal_kick", side: opp, players: { gk: gk?.id } });
    return;
  }
  pushMoment(m, { kind: "buildup", side, depth: 0.35 + rng() * 0.5 });
}

export function scoreGoal(m, side, scorer, assister, how) {
  const idx = idxOf(side);
  m.score[side]++;
  m.stats.shots[idx]++;
  m.stats.shotsOnTarget[idx]++;
  pushEvent(m, side, "goal", {
    player: scorer?.name,
    playerId: scorer?.id,
    assist: assister?.name,
    assistId: assister?.id,
    how,
    ...(how === "penalty" ? { penalty: true } : {}),
  });
  if (assister)
    pushEvent(m, side, "key_pass", { player: assister.name, playerId: assister.id });
}

function resolveGoalChance(m, side, route) {
  const rng = m.rng;
  const opp = other(side);
  const gk = gkOf(m, opp);
  const idx = idxOf(side);
  const cornerSide = rng() < 0.5 ? "top" : "bottom";
  if (route === "corner") {
    const taker = preferredTaker(m, side, "cornerTaker", cornerW);
    const scorer = weighted(
      rng,
      outfield(m, side).filter((p) => p.id !== taker?.id),
      headerW,
    );
    m.stats.corners[idx]++;
    pushEvent(m, side, "corner", {});
    scoreGoal(m, side, scorer, taker, "header");
    m.stats.xg[idx] += 0.35;
    say(
      m,
      pickLine(rng, [
        `GOAL! ${taker?.name} whips in the corner and ${scorer?.name} rises highest to head home!`,
        `GOAL! Chaos in the box from the corner and ${scorer?.name} powers a header past ${gk?.name}!`,
      ]),
      "goal",
      side,
    );
    pushMoment(m, {
      kind: "corner",
      side,
      outcome: "goal",
      cornerSide,
      players: { taker: taker?.id, target: scorer?.id, gk: gk?.id },
      scorerName: scorer?.name,
      assistName: taker?.name,
    });
    return;
  }
  const scorer = weighted(rng, outfield(m, side), scorerW);
  const assistPool = outfield(m, side).filter((p) => p.id !== scorer?.id);
  const assister = rng() < 0.78 ? weighted(rng, assistPool, assistW) : null;
  scoreGoal(m, side, scorer, assister, "open");
  m.stats.xg[idx] += 0.25 + rng() * 0.45;
  const style = rng();
  const longShare = clamp(0.22 * (m.wx?.longShots ?? 1), 0.05, 0.4);
  const finish = style < longShare ? "long" : style < longShare + 0.28 ? "cutback" : "through";
  say(
    m,
    pickLine(
      rng,
      finish === "long"
        ? [
            `GOAL! What a strike! ${scorer?.name} lets fly from distance and it flies into the top corner!`,
            `GOAL! ${scorer?.name} unleashes an absolute rocket from 25 yards!`,
          ]
        : [
            `GOAL! ${assister ? `${assister.name} slides it through and ` : ""}${scorer?.name} slots it past ${gk?.name}!`,
            `GOAL! ${scorer?.name} finishes clinically${assister ? ` after brilliant work from ${assister.name}` : ""}!`,
          ],
    ),
    "goal",
    side,
  );
  pushMoment(m, {
    kind: "attack",
    side,
    outcome: "goal",
    finish,
    players: { shooter: scorer?.id, assister: assister?.id, gk: gk?.id },
    scorerName: scorer?.name,
    assistName: assister?.name,
  });
}

function resolveShot(m, side) {
  const rng = m.rng;
  const opp = other(side);
  const idx = idxOf(side);
  const oidx = idxOf(opp);
  const shooter = weighted(rng, outfield(m, side), scorerW);
  if (!shooter) return;
  const assister =
    rng() < 0.55
      ? weighted(rng, outfield(m, side).filter((p) => p.id !== shooter.id), assistW)
      : null;
  const gk = gkOf(m, opp);
  m.stats.shots[idx]++;
  m.stats.xg[idx] += 0.04 + rng() * 0.12;
  if (assister)
    pushEvent(m, side, "key_pass", { player: assister.name, playerId: assister.id });
  const r = rng();
  let outcome;
  // A greasy ball: the keeper spills one he would normally hold
  if (r < 0.36 && gk && m.wx?.errors && rng() < m.wx.errors * 0.5) {
    m.stats.shots[idx]--; // scoreGoal counts the shot
    scoreGoal(m, side, shooter, assister, "error");
    say(m, keeperErrorLine(m, shooter, gk), "goal", side);
    pushMoment(m, { kind: "attack", side, outcome: "goal", finish: "long", players: { shooter: shooter.id, assister: assister?.id, gk: gk.id }, scorerName: shooter.name, assistName: assister?.name });
    return;
  }
  if (r < 0.36) {
    outcome = rng() < 0.28 ? "parried" : "saved";
    m.stats.shotsOnTarget[idx]++;
    m.stats.saves[oidx]++;
    pushEvent(m, side, "shot_on_target", { player: shooter.name, playerId: shooter.id });
    if (gk) pushEvent(m, opp, "save", { player: gk.name, playerId: gk.id });
    say(
      m,
      outcome === "parried"
        ? `${shooter.name} tests ${gk?.name}, who palms it behind for a corner!`
        : pickLine(rng, [
            `Good save! ${gk?.name} gets down well to stop ${shooter.name}'s effort.`,
            `${shooter.name} forces a smart stop from ${gk?.name}.`,
          ]),
      "chance",
      side,
    );
  } else if (r < 0.52) {
    outcome = "blocked";
    const blocker = weighted(rng, outfield(m, opp), defW);
    pushEvent(m, side, "shot_off_target", { player: shooter.name, playerId: shooter.id, blocked: true });
    if (blocker) pushEvent(m, opp, "blocked_shot", { player: blocker.name, playerId: blocker.id });
    say(m, `${shooter.name}'s shot is blocked by ${blocker?.name}.`, "chance", side);
    pushMoment(m, {
      kind: "attack",
      side,
      outcome,
      finish: "edge",
      players: { shooter: shooter.id, assister: assister?.id, gk: gk?.id, blocker: blocker?.id },
      scorerName: shooter.name,
    });
    return;
  } else if (r < 0.56) {
    outcome = "post";
    pushEvent(m, side, "shot_off_target", { player: shooter.name, playerId: shooter.id, woodwork: true });
    say(m, `OFF THE POST! ${shooter.name} is so close to scoring!`, "chance", side);
  } else {
    outcome = "wide";
    pushEvent(m, side, "shot_off_target", { player: shooter.name, playerId: shooter.id });
    say(
      m,
      pickLine(rng, [
        `${shooter.name} drags his shot wide.`,
        `${shooter.name} fires over the bar.`,
        `Wayward effort from ${shooter.name}.`,
      ]),
      "chance",
      side,
    );
  }
  pushMoment(m, {
    kind: "attack",
    side,
    outcome,
    finish: rng() < clamp(0.35 * (m.wx?.longShots ?? 1), 0.1, 0.6) ? "long" : "through",
    players: { shooter: shooter.id, assister: assister?.id, gk: gk?.id },
    scorerName: shooter.name,
  });
  if (outcome === "parried") {
    // The live view parries it behind on the side the corner is then taken from
    const shot = m.moments[m.moments.length - 1];
    resolveCorner(m, side, true);
    shot.cornerSide = m.moments[m.moments.length - 1].cornerSide;
  }
}

function resolveCorner(m, side, fromSave) {
  const rng = m.rng;
  const opp = other(side);
  const idx = idxOf(side);
  m.stats.corners[idx]++;
  pushEvent(m, side, "corner", {});
  const taker = preferredTaker(m, side, "cornerTaker", cornerW);
  const target = weighted(
    rng,
    outfield(m, side).filter((p) => p.id !== taker?.id),
    headerW,
  );
  const gk = gkOf(m, opp);
  const cornerSide = rng() < 0.5 ? "top" : "bottom";
  const r = rng();
  let outcome;
  let defender = null;
  if (r < 0.55) {
    outcome = "cleared";
    defender = weighted(rng, outfield(m, opp), headerW);
    if (defender) {
      pushEvent(m, opp, "clearance", { player: defender.name, playerId: defender.id });
      pushEvent(m, opp, "aerial_duel_won", { player: defender.name, playerId: defender.id });
    }
    if (!fromSave)
      say(m, `Corner to ${m[side].name}. ${defender?.name} heads it clear.`, "set", side);
  } else if (r < 0.72) {
    outcome = "saved";
    m.stats.shots[idx]++;
    m.stats.xg[idx] += 0.08;
    m.stats.shotsOnTarget[idx]++;
    m.stats.saves[idxOf(opp)]++;
    pushEvent(m, side, "shot_on_target", { player: target?.name, playerId: target?.id });
    if (gk) pushEvent(m, opp, "save", { player: gk.name, playerId: gk.id });
    say(m, `${target?.name} meets the corner with a header, but ${gk?.name} saves!`, "chance", side);
  } else {
    outcome = "wide";
    m.stats.shots[idx]++;
    m.stats.xg[idx] += 0.08;
    pushEvent(m, side, "shot_off_target", { player: target?.name, playerId: target?.id });
    say(m, `${target?.name} gets his head to the corner but it loops over.`, "chance", side);
  }
  pushMoment(m, {
    kind: "corner",
    side,
    outcome,
    cornerSide,
    fromSave, // parried behind: taken from the side the ball went out
    players: { taker: taker?.id, target: target?.id, gk: gk?.id, defender: defender?.id },
    scorerName: target?.name,
  });
}

function resolveFoul(m, victimSide) {
  const rng = m.rng;
  const foulSide = other(victimSide);
  if (!outfield(m, foulSide).length || !outfield(m, victimSide).length) return;
  // (a man on a yellow keeps out of the next tackle)
  const onYellow = m[foulSide].yellows;
  const fouler = weighted(rng, outfield(m, foulSide), (p) => defW(p) * (onYellow[p.id] ? 0.45 : 1));
  const victim = weighted(
    rng,
    outfield(m, victimSide),
    (p) => (p.dribbling || 50) + (p.pace || 50),
  );
  m.stats.fouls[idxOf(foulSide)]++;
  pushEvent(m, foulSide, "foul", { player: fouler.name, playerId: fouler.id });
  pushEvent(m, victimSide, "foul_won", { player: victim.name, playerId: victim.id });
  const loc = { x: 25 + rng() * 60, y: 6 + rng() * 56 };

  let card = null;
  const cr = rng();
  const yellowMult = sideEffects(m, foulSide).yellow;
  // About 0.15 red cards a match, as in the real game: a straight red is rare, and
  // a man already booked usually gets a last word before he gets a second yellow
  if (cr < STRAIGHT_RED) card = bookPlayer(m, foulSide, fouler, true);
  else if (cr < 0.16 * yellowMult * (onYellow[fouler.id] ? SECOND_YELLOW : 1)) card = bookPlayer(m, foulSide, fouler, false);

  if (card === "yellow")
    say(m, `${fouler.name} is booked for a cynical foul on ${victim.name}.`, "card", foulSide);
  else if (card === "second_yellow")
    say(
      m,
      `SECOND YELLOW! ${fouler.name} is sent off! ${m[foulSide].name} are down to ${m[foulSide].onPitch.length}.`,
      "red",
      foulSide,
    );
  else if (card === "red")
    say(m, `STRAIGHT RED! ${fouler.name} is off after a reckless challenge on ${victim.name}!`, "red", foulSide);
  let told = !!card;
  if (!card && rng() < 0.35) {
    say(m, `Free kick to ${m[victimSide].name} after ${fouler.name} brings down ${victim.name}.`, "info", victimSide);
    told = true;
  }

  pushMoment(m, {
    kind: "foul",
    side: victimSide,
    loc,
    card,
    players: { fouler: fouler.id, victim: victim.id },
    foulerName: fouler.name,
    foulSide,
    told, // the commentary mentions it, so the live view shows the foul even when it is not a highlight
  });

  if (loc.x > 72 && Math.abs(loc.y - 34) < 22 && !m.heroTakes?.(victimSide, "free_kick", loc)) resolveFreeKick(m, victimSide, loc, { victim: victim.id, fouler: fouler.id });
}

function resolveFreeKick(m, side, loc, foul = {}) {
  const rng = m.rng;
  const opp = other(side);
  const idx = idxOf(side);
  const taker = preferredTaker(
    m,
    side,
    "freeKickTaker",
    (p) => (p.shooting || 50) + (p.passing || 50),
  );
  const gk = gkOf(m, opp);
  pushEvent(m, side, "free_kick", { player: taker?.name, playerId: taker?.id });
  const r = rng();
  let outcome;
  if (r < 0.06) {
    outcome = "goal";
    scoreGoal(m, side, taker, null, "free_kick");
    say(m, `GOAL! A stunning free kick from ${taker?.name}! It curls over the wall and into the net!`, "goal", side);
  } else if (r < 0.3) {
    outcome = "saved";
    m.stats.shots[idx]++;
    m.stats.xg[idx] += 0.06;
    m.stats.shotsOnTarget[idx]++;
    m.stats.saves[idxOf(opp)]++;
    pushEvent(m, side, "shot_on_target", { player: taker?.name, playerId: taker?.id });
    if (gk) pushEvent(m, opp, "save", { player: gk.name, playerId: gk.id });
    say(m, `${taker?.name}'s free kick is tipped away by ${gk?.name}.`, "chance", side);
  } else if (r < 0.62) {
    outcome = "wall";
    m.stats.shots[idx]++;
    m.stats.xg[idx] += 0.06;
    say(m, `${taker?.name}'s free kick smashes into the wall.`, "set", side);
  } else {
    outcome = "wide";
    m.stats.shots[idx]++;
    m.stats.xg[idx] += 0.06;
    pushEvent(m, side, "shot_off_target", { player: taker?.name, playerId: taker?.id });
    say(m, `${taker?.name} curls the free kick just wide of the post.`, "chance", side);
  }
  pushMoment(m, {
    kind: "free_kick",
    side,
    outcome,
    loc,
    // The foul that won it, so the live view can show it when it was not shown itself
    players: { taker: taker?.id, gk: gk?.id, victim: foul.victim, fouler: foul.fouler },
    scorerName: taker?.name,
  });
}

export function resolvePenalty(m, side) {
  const rng = m.rng;
  const opp = other(side);
  const idx = idxOf(side);
  if (!outfield(m, opp).length || !outfield(m, side).length) return;
  const fouler = weighted(rng, outfield(m, opp), defW);
  const victim = weighted(rng, outfield(m, side), scorerW);
  // The designated taker if he is on the pitch, else the best from the spot
  const taker = penaltyTaker(outfield(m, side), m[side].penaltyTaker);
  const gk = gkOf(m, opp);
  m.stats.fouls[idxOf(opp)]++;
  pushEvent(m, opp, "foul", { player: fouler.name, playerId: fouler.id });
  pushEvent(m, side, "foul_won", { player: victim.name, playerId: victim.id });
  pushEvent(m, side, "penalty", { player: taker?.name, playerId: taker?.id });
  let card = null;
  if (rng() < (m[opp].yellows[fouler.id] ? 0.12 : 0.3)) card = bookPlayer(m, opp, fouler, rng() < 0.06);
  say(m, `PENALTY! ${fouler.name} brings down ${victim.name} in the box!`, "penalty", side);
  const r = rng();
  let outcome;
  const conv = penaltyConversion(taker, gk);
  m.stats.xg[idx] += 0.76;
  if (r < conv) {
    outcome = "goal";
    scoreGoal(m, side, taker, null, "penalty");
    say(m, `GOAL! ${taker?.name} sends ${gk?.name} the wrong way from the spot!`, "goal", side);
  } else if (r < conv + (1 - conv) * 0.62) {
    outcome = "saved";
    m.stats.shots[idx]++;
    m.stats.shotsOnTarget[idx]++;
    m.stats.saves[idxOf(opp)]++;
    pushEvent(m, side, "shot_on_target", { player: taker?.name, playerId: taker?.id, penalty: true });
    pushEvent(m, side, "penalty_missed", { player: taker?.name, playerId: taker?.id, saved: true });
    if (gk) pushEvent(m, opp, "save", { player: gk.name, playerId: gk.id, penaltySave: true });
    say(m, `SAVED! ${gk?.name} guesses right and denies ${taker?.name}!`, "chance", side);
  } else {
    outcome = "wide";
    m.stats.shots[idx]++;
    pushEvent(m, side, "shot_off_target", { player: taker?.name, playerId: taker?.id, penalty: true });
    pushEvent(m, side, "penalty_missed", { player: taker?.name, playerId: taker?.id });
    say(m, `MISSED! ${taker?.name} blazes the penalty over the bar!`, "chance", side);
  }
  pushMoment(m, {
    kind: "penalty",
    side,
    outcome,
    card,
    players: { taker: taker?.id, gk: gk?.id, fouler: fouler.id, victim: victim.id },
    scorerName: taker?.name,
    foulerName: fouler.name,
    dive: rng() < 0.5 ? -1 : 1,
  });
}

function resolveOffside(m, side) {
  const rng = m.rng;
  const runner = weighted(
    rng,
    outfield(m, side).filter((p) => p.position !== "DEF"),
    (p) => p.pace || 50,
  );
  if (!runner) return;
  m.stats.offsides[idxOf(side)]++;
  pushEvent(m, side, "offside", { player: runner.name, playerId: runner.id });
  if (rng() < 0.5) say(m, `The flag goes up — ${runner.name} was offside.`, "info", side);
  pushMoment(m, { kind: "offside", side, players: { runner: runner.id } });
}

function resolveInjury(m, side) {
  const rng = m.rng;
  const s = m[side];
  const pool = outfield(m, side);
  if (!pool.length) return;
  // Tired, jaded legs are the ones that tear
  const victim = weighted(rng, pool, (p) => injuryRiskMult(s.fitness[p.id], s.fatigueLoad?.[p.id]));
  if (s.injured.includes(victim.id)) return;
  s.injured.push(victim.id);
  pushEvent(m, side, "injury", { player: victim.name, playerId: victim.id });
  say(m, `${victim.name} is down and needs treatment...`, "injury", side);
  pushMoment(m, {
    kind: "injury",
    side,
    players: { victim: victim.id },
    victimName: victim.name,
  });
  if (s.subsUsed < s.maxSubs && s.bench.length && (s.autoSub || !s.isUser)) {
    const repl =
      s.bench
        .filter((b) => b.position === victim.position)
        .sort((a, b) => b.overall - a.overall)[0] ||
      s.bench.find((b) => b.position !== "GK");
    if (repl) makeSubstitution(m, side, victim.id, repl.id, "injury");
  }
}

// ── Instant result ───────────────────────────────────────────────────────────
// ── Weather lines ────────────────────────────────────────────────────────────
const KO_TEXT = (min) => {
  const h = Math.floor((min || 0) / 60) % 24;
  return `${h % 12 || 12}:${String((min || 0) % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
/** The commentator sets the scene at kick-off. */
function conditionsLine(m) {
  const c = m.conditions;
  if (!c) return null;
  const at = c.phase === "night" ? "under the floodlights" : c.phase === "evening" ? "as the light fades" : c.phase === "day" ? "in the early kick-off" : "this afternoon";
  if (c.roofClosed) return `The roof is closed against the ${WEATHERS[c.weather]?.name.toLowerCase() || "weather"} outside: a dry, still pitch ${at} (${c.temp}°C).`;
  const pick = (arr) => arr[Math.floor(m.rng() * arr.length)];
  switch (c.weather) {
    case "rain":
      return pick([`Steady rain falling ${at}, ${c.temp}°C. The ball will skid off this surface.`, `It's wet ${at} — ${c.temp}°C and the pitch is slick.`]);
    case "heavyRain":
      return pick([`The rain is hammering down ${at}. Puddles are forming already — ${c.temp}°C.`, `A downpour ${at}: this will be a battle as much as a football match.`]);
    case "snow":
      return pick([`Snow is falling ${at} and it's ${c.temp}°C. The ground staff have cleared the lines — just about.`, `A white pitch ${at}: ${c.temp}°C, snow coming down and an orange ball would not go amiss.`]);
    case "fog":
      return pick([`Fog has rolled in ${at}. From up here we can barely see the far touchline.`, `It's a real pea-souper ${at} — ${c.temp}°C and the visibility isn't great.`]);
    case "wind":
      return pick([`A strong wind is swirling round the ground ${at} (${c.temp}°C). Long balls will be a lottery.`, `It's blowing a gale ${at}: the keepers will have their work cut out with crosses.`]);
    case "cloudy":
      return `Grey skies ${at}, ${c.temp}°C. Kick-off ${KO_TEXT(c.kickoff)}.`;
    default:
      return c.phase === "night" ? `A clear night under the lights, ${c.temp}°C.` : c.temp >= 26 ? `Blazing sunshine and ${c.temp}°C — the legs will be tested today.` : `Clear skies ${at}, ${c.temp}°C. Perfect for football.`;
  }
}
function slipLine(m, loser, winner) {
  const w = m.conditions?.weather;
  const pick = (arr) => arr[Math.floor(m.rng() * arr.length)];
  if (w === "snow") return pick([`${loser.name} loses his footing in the snow and ${winner.name} nips in.`, `The ball holds up in the snow and ${winner.name} takes it off ${loser.name}.`]);
  if (w === "rain" || w === "heavyRain") return pick([`${loser.name} slips on the wet surface and ${winner.name} pounces.`, `The ball skids away from ${loser.name} on the slick pitch — ${winner.name} picks it up.`, `${loser.name}'s pass sticks in a puddle and ${winner.name} steals in.`]);
  if (w === "wind") return pick([`The wind takes ${loser.name}'s long ball out of play… no, ${winner.name} gathers it.`, `${loser.name}'s cross is caught by the wind and ${winner.name} clears.`]);
  if (w === "fog") return `${loser.name} loses sight of the ball in the fog and ${winner.name} takes it.`;
  return `${loser.name} miscontrols and ${winner.name} takes it.`;
}
function keeperErrorLine(m, shooter, gk) {
  const w = m.conditions?.weather;
  if (w === "snow") return `GOAL! ${shooter.name}'s shot skids off the snow and under ${gk.name}! A howler in the conditions.`;
  if (w === "fog") return `GOAL! ${gk.name} never saw ${shooter.name}'s shot coming through the fog!`;
  if (w === "wind") return `GOAL! The wind takes ${shooter.name}'s effort and it dips over a stranded ${gk.name}!`;
  return `GOAL! ${shooter.name}'s shot is straight at ${gk.name} but the wet ball squirms through his gloves!`;
}
/** Now and then the commentator mentions the weather during a quiet minute. */
function weatherAside(m) {
  const c = m.conditions;
  if (!c || c.roofClosed || m.rng() > 0.03) return;
  const lines = {
    rain: ["The rain hasn't let up.", "Players are struggling to keep their feet out there."],
    heavyRain: ["The water is standing in both penalty areas now.", "Every pass is holding up in this rain."],
    snow: ["The snow is getting heavier.", "The lines are disappearing under the snow again."],
    fog: ["The fog is thickening — the far side of the pitch is a mystery.", "Hard to make out who's who on the far side in this fog."],
    wind: ["Another gust sends the ball sailing out of play.", "The wind is making every high ball an adventure."],
  }[c.weather];
  if (c.temp >= 28 && (c.phase === "day" || c.phase === "afternoon")) {
    say(m, m.rng() < 0.5 ? "The heat is taking its toll — players gulping water at every stoppage." : "A drinks break would be welcome in this heat.", "info");
    return;
  }
  if (lines) say(m, lines[Math.floor(m.rng() * lines.length)], "info");
}

export function simulateToEnd(m, maxSteps = 250) {
  let guard = 0;
  while (m.period !== "FT" && guard++ < maxSteps) stepMinute(m);
  return m;
}

// ── Final summary for the finalizer ──────────────────────────────────────────
export function buildMatchResult(m) {
  const totalPoss = m.possession.home + m.possession.away || 1;
  const homePoss = Math.round((m.possession.home / totalPoss) * 100);
  const subsIn = (side) =>
    m.events
      .filter((e) => e.type === "substitution" && e.teamId === m[side].teamId)
      .map((e) => ({ playerId: e.playerInId, minute: e.minute, outId: e.playerOutId }));
  return {
    matchId: m.matchId,
    homeScore: m.score.home,
    awayScore: m.score.away,
    ...(m.aet ? { aet: true } : {}),
    ...(m.shootout ? { shootout: m.shootout } : {}),
    events: m.events,
    commentary: m.commentary,
    momentum: m.momentumHistory,
    ...(m.conditions ? { conditions: m.conditions } : {}),
    lineups: {
      [m.home.teamId]: { starters: m.home.lineupIds, subs: subsIn("home") },
      [m.away.teamId]: { starters: m.away.lineupIds, subs: subsIn("away") },
    },
    fitness: { ...m.home.fitness, ...m.away.fitness },
    ...(m.heroRatings ? { heroRatings: m.heroRatings } : {}),
    sentOff: [
      ...m.home.sentOff.map((p) => ({ playerId: p.id, teamId: m.home.teamId })),
      ...m.away.sentOff.map((p) => ({ playerId: p.id, teamId: m.away.teamId })),
    ],
    injured: [
      ...m.home.injured.map((id) => ({ playerId: id, teamId: m.home.teamId })),
      ...m.away.injured.map((id) => ({ playerId: id, teamId: m.away.teamId })),
    ],
    matchStats: {
      possession: [homePoss, 100 - homePoss],
      shots: [...m.stats.shots],
      shotsOnTarget: [...m.stats.shotsOnTarget],
      corners: [...m.stats.corners],
      fouls: [...m.stats.fouls],
      yellowCards: [...m.stats.yellowCards],
      redCards: [...m.stats.redCards],
      offsides: [...m.stats.offsides],
      saves: [...m.stats.saves],
      xg: m.stats.xg.map((v) => Math.round(v * 100) / 100),
    },
  };
}
