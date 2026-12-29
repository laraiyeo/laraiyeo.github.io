/**
 * pcCore.js — the player himself: his attributes, overall, levels, perks and
 * how they are written onto the ordinary player object his club has.
 *
 * `state.pc` is the player career. `state.playerTeam` is the club he plays
 * for; in its squad there is a normal player with id `pc.heroId`, so tables,
 * line-ups, stats and awards treat him like anybody else. What `pc.attrs`
 * says always wins: applyHero() rewrites that player after every action.
 */
import { ARCHETYPE, ATTRS, clausePack, GK_ATTRS, KIND_LINE, ORIGIN, PERK_TIERS, ROLE_KIND, ROLE_WEIGHTS, TRAIT_IDS, GROWTHS, GROWTH_FITS, BOOTS, SLOT_LEVELS } from "./pcData";
import { bodyOf, createCustomPlayer, createdPositionRatings, playerValue, playerWage, roleGroup } from "../utils/customSquad";
import { diff } from "../utils/difficulty";

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hashOf = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};
/** 0..1, the same every time for the same words. */
export const roll = (...parts) => {
  let t = (hashOf(parts.join("|")) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const pickOf = (list, ...parts) => list[Math.floor(roll(...parts) * list.length) % list.length];

export const pcOn = (state) => !!state?.pc && !state.pc.retired;
export const kindOf = (pc) => ROLE_KIND[pc?.role] || "CM";
export const lineOf = (pc) => KIND_LINE[kindOf(pc)];
export const isKeeper = (pc) => pc?.role === "GK";
export const myClub = (state) => (state?.teams || []).find((t) => t.id === state.playerTeam) || null;
export const myPlayer = (state) => myClub(state)?.players?.find((p) => p.id === state.pc?.heroId) || null;
/** Everything that works for him: his archetype's perk, the ones picked level by level, and the learned ones he wears. */
export const activePerks = (pc) => [...(pc?.perks || []), ...(pc?.slots || []).filter((id) => id && !pc.perks.includes(id))];
export const hasPerk = (pc, id) => !!pc && (!!pc.perks?.includes(id) || !!pc.slots?.includes(id));
/** Attributes that came later: an older save gets them from what he was already good at. */
export const curlFrom = (a) => Math.round((a.finishing ?? 50) * 0.4 + (a.setPieces ?? 50) * 0.6);
export function mended(pc) {
  if (!pc?.attrs) return pc;
  let p = pc.attrs.curl != null ? pc : { ...pc, attrs: { ...pc.attrs, curl: curlFrom(pc.attrs) } };
  // Clauses for his position (contracts from before that paid every position by the goal)
  const kind = kindOf(p);
  if (p.contract && p.contract.pos !== kind) p = { ...p, contract: fitClauses(p.contract, kind) };
  if ((p.offers || []).some((o) => o.pos !== kind)) p = { ...p, offers: p.offers.map((o) => (o.pos === kind ? o : { ...fitClauses(o, kind), ...(o.open ? { open: fitClauses(o.open, kind) } : {}) })) };
  // What the squad's statistics don't count for him, from the matches still in his log
  if (!p.tally) p = { ...p, tally: tallyOf(p.log || []) };
  if (p.nation && !p.nation.line) p = { ...p, nation: { ...p.nation, line: (p.log || []).filter((l) => l.nation && l.played).reduce(countLine, {}) } };
  return p;
}
/** The bonuses only some positions get, and which. */
export const CLAUSE_FOR = { goalBonus: ["CM", "CAM", "W", "ST"], hatBonus: ["CAM", "W", "ST"], assistBonus: ["CB", "FB", "CDM", "CM", "CAM", "W", "ST"], keyBonus: ["CDM", "CM", "CAM", "W"], ballBonus: ["CB", "FB", "CDM", "CM"], cleanBonus: ["GK", "CB", "FB"], saveBonus: ["GK"], penSaveBonus: ["GK"] };
export const clauseFits = (id, kind) => !CLAUSE_FOR[id] || CLAUSE_FOR[id].includes(kind);
/** The same paper for another position: what doesn't fit goes, and its usual clauses come in for it. */
export function fitClauses(c, kind) {
  const out = { ...c, pos: kind }, gone = Object.keys(CLAUSE_FOR).filter((id) => out[id] > 0 && !clauseFits(id, kind));
  if (!gone.length) return out;
  gone.forEach((id) => (out[id] = 0));
  Object.entries(clausePack(kind, c.wage)).forEach(([id, v]) => !out[id] && (out[id] = v));
  return out;
}
const COUNTED = ["won", "keyPasses", "dribbles", "onTarget", "conceded", "penSaves"];
/** One match (a line of pc.log) added to a set of numbers. */
export const countLine = (t, l) => ({
  ...Object.fromEntries(COUNTED.map((k) => [k, (t[k] || 0) + (k === "conceded" ? l.stats?.against ?? l.them ?? 0 : l.stats?.[k] || 0)])),
  cleanSheets: (t.cleanSheets || 0) + (l.them === 0 && l.minutes >= 60 ? 1 : 0), saves: (t.saves || 0) + (l.saves || 0),
});
/** { season: numbers } of his club matches in the log (a full log has lost the start of its oldest season: left out). */
function tallyOf(log) {
  const out = {}, first = log.length >= 80 ? log[log.length - 1].s : null;
  log.forEach((l) => l.played && !l.nation && l.comp !== "Friendly" && l.s !== first && (out[l.s] = countLine(out[l.s] || {}, l)));
  return out;
}

// ── Overall ──────────────────────────────────────────────────────────────────
/** His overall in a role from his attributes (one decimal). */
export function overallExact(attrs, role) {
  const w = ROLE_WEIGHTS[ROLE_KIND[role] || "CM"];
  let t = 0, n = 0;
  for (const k of Object.keys(w)) {
    t += (attrs[k] ?? 50) * w[k];
    n += w[k];
  }
  return t / n;
}
export const overallOf = (pc) => clamp(Math.round(overallExact(pc.attrs, pc.role)), 30, 99);

/** The attributes that count for his position, most important first. */
export const keyAttrs = (pc) => Object.entries(ROLE_WEIGHTS[kindOf(pc)]).sort((a, b) => b[1] - a[1]).map(([k]) => k);

/** How far an attribute can go for his archetype. */
export function attrCap(pc, k) {
  const a = ARCHETYPE[pc.archetype] || {};
  if (!isKeeper(pc) && GK_ATTRS.includes(k)) return 25;
  if (a.id === "allrounder") return 95;
  if (a.strong?.includes(k)) return 99;
  if (a.weak?.includes(k)) return 84;
  return 93;
}
/** Points one more step of an attribute costs (dearer once he's past his ceiling). */
export function attrCost(pc, k) {
  const v = pc.attrs[k] ?? 50;
  // (a keeper's game is four attributes: each of them is worth more, and costs more)
  const base = (v < 70 ? 1 : v < 80 ? 2 : v < 87 ? 3 : v < 93 ? 4 : 6) * (GK_ATTRS.includes(k) ? 2 : 1);
  return overallExact(pc.attrs, pc.role) >= (pc.ceiling || 90) ? base * 2 : base;
}

/** Starting attributes: his origin's level, bent by his archetype. */
export function startAttrs({ role, archetype, origin, seed = "x", age = 17 }) {
  const o = ORIGIN[origin] || ORIGIN.academy, a = ARCHETYPE[archetype] || {}, kind = ROLE_KIND[role] || "CM", w = ROLE_WEIGHTS[kind], top = Math.max(...Object.values(w));
  const target = clamp(o.start + clamp(age - 17, 0, 6) * 0.9, 50, 74), attrs = {};
  ATTRS.forEach((k) => {
    const gk = GK_ATTRS.includes(k);
    let v = role === "GK" ? (gk ? target : target - 24) : gk ? 12 : target - 9 + ((w[k] || 0) / top) * 9;
    v += (a.strong?.includes(k) ? 6 : 0) - (a.weak?.includes(k) ? 6 : 0) + (o.bonus?.[k] || 0) + (roll(seed, k) - 0.5) * 5;
    attrs[k] = v;
  });
  // Moved up or down together until the overall is what it should be
  for (let i = 0; i < 4; i++) {
    const d = target - overallExact(attrs, role);
    ATTRS.forEach((k) => (role === "GK") === GK_ATTRS.includes(k) && (attrs[k] += d));
  }
  ATTRS.forEach((k) => (attrs[k] = Math.round(clamp(attrs[k], 8, 88))));
  return attrs;
}

// ── Onto the squad's player ──────────────────────────────────────────────────
const avg = (...v) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
export function faceStats(a) {
  return {
    pace: avg(a.acceleration, a.sprint), shooting: Math.round(a.finishing * 0.45 + a.power * 0.2 + a.longShots * 0.2 + a.setPieces * 0.15), passing: Math.round(a.shortPass * 0.45 + a.vision * 0.35 + a.crossing * 0.2),
    dribbling: Math.round(a.control * 0.5 + a.agility * 0.3 + a.composure * 0.2), defending: avg(a.tackling, a.marking), physical: Math.round(a.strength * 0.4 + a.stamina * 0.35 + a.heading * 0.25),
  };
}
const detailed = (a, gk) => ({
  attacking_crossing: a.crossing, attacking_finishing: a.finishing, attacking_heading_accuracy: a.heading, attacking_short_passing: a.shortPass, attacking_volleys: avg(a.finishing, a.control),
  skill_dribbling: a.control, skill_curve: a.curl ?? avg(a.setPieces, a.crossing), skill_fk_accuracy: a.setPieces, skill_long_passing: avg(a.vision, a.shortPass), skill_ball_control: a.control,
  movement_acceleration: a.acceleration, movement_sprint_speed: a.sprint, movement_agility: a.agility, movement_reactions: a.composure, movement_balance: a.agility,
  power_shot_power: a.power, power_jumping: a.heading, power_stamina: a.stamina, power_strength: a.strength, power_long_shots: a.longShots,
  mentality_aggression: avg(a.strength, a.tackling), mentality_interceptions: a.marking, mentality_positioning: avg(a.finishing, a.composure), mentality_vision: a.vision, mentality_penalties: a.setPieces, mentality_composure: a.composure,
  defending_marking_awareness: a.marking, defending_standing_tackle: a.tackling, defending_sliding_tackle: a.tackling,
  goalkeeping_diving: gk ? a.diving : 10, goalkeeping_handling: gk ? a.handling : 10, goalkeeping_kicking: gk ? a.shortPass : 10, goalkeeping_positioning: gk ? a.positioning : 10, goalkeeping_reflexes: gk ? a.reflexes : 10,
});

const sigOf = (pc) => `${ATTRS.map((k) => pc.attrs[k]).join(".")}|${pc.name}|${pc.role}|${pc.contract?.wage || 0}|${pc.contract?.until || 0}|${pc.ceiling}|${pc.number || 0}|${pc.boots}|${pc.look?.height || ""}${pc.look?.build ?? ""}`;

/** The squad's player with everything pc says about him (the same object when nothing changed). */
export function applyHero(p, pc, season = 1) {
  const sig = `${sigOf(pc)}|${p.age}|${season}`, overall = overallOf(pc);
  if (p.pcSig === sig && p.overall === overall && !p.retiring && p.isHero && !p.transferRequest) return p;
  const gk = isKeeper(pc), fs = faceStats(pc.attrs), position = roleGroup(pc.role), potential = Math.max(overall, pc.ceiling || overall);
  const { retiring, transferRequest, listed, ...rest } = p;
  const age = p.age || 17;
  return {
    ...rest, ...(gk ? { ...fs, shooting: Math.min(fs.shooting, 40), defending: Math.min(fs.defending, 40) } : fs),
    isHero: true, pcSig: sig, name: pc.short || pc.name, fullName: pc.name, overall, potential, position, exactOverall: overallExact(pc.attrs, pc.role),
    originalPositions: [pc.role, ...(pc.secondary || [])].join(", "), positionRatings: createdPositionRatings(pc.role, pc.secondary || [], overall), detailedAttrs: detailed(pc.attrs, gk),
    value: playerValue({ overall, age, position, potential, skillMoves: hasPerk(pc, "trickster") ? 5 : 3, weakFoot: 3 }),
    wage: pc.contract?.wage || playerWage({ overall, age }), contract: Math.max(1, (pc.contract?.until || season) - season + 1), skillMoves: hasPerk(pc, "trickster") ? 5 : 3,
    ...(pc.number ? { jerseyNumber: pc.number } : {}), ...(pc.look?.height ? bodyOf(pc.look) : {}), bootColor: BOOTS.find((b) => b.id === pc.boots)?.color,
  };
}

/** A brand new player for a new career. spec: { name, nationality, age, role, foot, look, id, archetype, origin, personality, number } */
export function createHero(spec, team, { season = 1, week = 1 } = {}) {
  const role = ROLE_KIND[spec.role] ? spec.role : "ST", origin = ORIGIN[spec.origin] ? spec.origin : "academy", o = ORIGIN[origin];
  const arche = ARCHETYPE[spec.archetype]?.kinds.includes(ROLE_KIND[role]) ? spec.archetype : "allrounder";
  const age = clamp(Number(spec.age) || 17, o.minAge || 16, o.maxAge || 23);
  const attrs = startAttrs({ role, archetype: arche, origin, seed: spec.id || spec.name, age });
  const parts = String(spec.name || "New Player").trim().split(/\s+/), name = parts.join(" ").slice(0, 28) || "New Player";
  const traits = { pro: 30, heart: 30, showman: 30 };
  Object.entries(o.mood || {}).forEach(([k, v]) => (traits[k] += v));
  if (TRAIT_IDS.includes(spec.personality)) traits[spec.personality] += 18;
  const pc = {
    v: 1, heroId: String(spec.id), name, short: parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : name, look: spec.look || null, nationality: spec.nationality || "England", foot: spec.foot === "Left" ? "Left" : "Right",
    role, secondary: [], origin, archetype: arche, attrs, ceiling: o.ceiling, level: 1, xp: 0, points: 6, perks: [ARCHETYPE[arche].signature], tiers: {},
    manager: o.manager, team: 50, followers: o.fans, traits, cash: o.cash, home: "digs", goods: [], boots: "worn", bootsOwned: ["worn"], sponsors: [], sponsorOffers: [],
    agent: "uncle", aim: null, offers: [], request: null, loan: null, contract: null, week: { key: `${season}:${week}`, drills: 0, acts: 0 }, edge: 0,
    log: [], seasons: [], clubs: [], crowd: o.id === "academy" ? 60 : o.id === "family" ? 46 : 50, media: o.id === "wonderkid" || o.id === "family" ? 58 : 50, sharp: 70, nation: { caps: 0, goals: 0, assists: 0, called: false, won: 0, line: {} }, rivals: [], mentor: null, captain: false, duties: { pens: false, fks: false, corners: false },
    tally: { apps: 0 }, feed: [], event: null, press: null, done: {}, drillBest: {}, honours: [], golden: 0, hats: 0, xpBook: {}, xpLog: [], xpPaid: [], number: Number(spec.number) || 0, started: { season, week, teamId: team.id, age }, flags: {},
  };
  const overall = overallOf(pc);
  const base = createCustomPlayer({ name, nationality: pc.nationality, age, role, overall, potential: pc.ceiling, foot: pc.foot, look: spec.look || undefined }, { id: pc.heroId });
  const weekly = Math.max(600, Math.round(playerWage({ overall, age }) * 0.55 / 50) * 50);
  pc.contract = { teamId: team.id, wage: weekly, until: season + 2, role: "prospect", pos: kindOf(pc), ...clausePack(kindOf(pc), weekly), release: 0, signed: season, signedW: week };
  pc.deal = { s: season, w: week };
  pc.clubs = [{ teamId: team.id, name: team.name, color: team.teamColor || "", logo: team.teamLogoUrl || "", from: season, fromW: week }];
  const used = new Set((team.players || []).map((p) => Number(p.jerseyNumber)));
  if (!pc.number || used.has(pc.number)) pc.number = [spec.number, 9, 7, 10, 11, 17, 19, 20, 21, 23, 27, 29, 33, 37, 39, 41, 44, 47, 77, 88].map(Number).find((n) => n > 0 && !used.has(n)) || 99;
  const player = applyHero({
    ...base, age, teamId: team.id, teamName: team.name, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", statistics: {}, morale: 80, fitness: 100, badges: {},
    teamHistory: [{ teamId: team.id, teamName: team.name, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", startSeason: season, startWeek: week }],
  }, pc, season);
  return { pc, player };
}

// ── The shape of his career ─────────────────────────────────────────────────
/** The same for the whole career, from where he comes from. */
export function growthOf(pc) {
  const fits = GROWTH_FITS[pc?.origin] || GROWTH_FITS.academy;
  return GROWTHS.find((g) => g.id === (pc?.growth || fits[Math.floor(roll(pc?.heroId, pc?.name, "growth") * fits.length)])) || GROWTHS[1];
}
export const growthRate = (pc, age = 20, training = false) => {
  const g = growthOf(pc);
  return g.xp[age <= 21 ? 0 : age <= 25 ? 1 : age <= 29 ? 2 : 3] * (training ? g.drills || 1 : 1);
};

// ── XP, levels, points ───────────────────────────────────────────────────────
export const xpNeed = (level) => 900 + 55 * (level - 1);
export const pointsFor = (level) => (level % 5 === 0 ? 5 : 3);

/** More XP (scaled by difficulty, personality and perks): levels up as often as it takes. */
export function addXp(state, pc, amount, { training = false } = {}) {
  let k = 0.5 + 0.5 * diff(state, "training");
  if (hasPerk(pc, "student")) k *= 1.1;
  if (training && hasPerk(pc, "quickstudy")) k *= 1.25;
  if (training) k *= 1 + clamp((pc.traits.pro - 30) / 250, 0, 0.25);
  k *= growthRate(pc, myPlayer(state)?.age || 20, training);
  const gained = Math.max(0, Math.round(amount * k));
  let { level, xp, points } = pc, ups = 0;
  xp += gained;
  while (xp >= xpNeed(level)) {
    xp -= xpNeed(level);
    level++;
    ups++;
    points += pointsFor(level);
  }
  return { pc: { ...pc, level, xp, points }, gained, ups };
}

/**
 * What he put his points into this week, oldest first: [{ k, cost }]. It can be
 * taken back until the week is over (undoSpend).
 */
export const spentNow = (pc) => (pc?.spent && pc.spent.key === pc.week?.key ? pc.spent.list : []);
/** Put points into an attribute. */
export function raiseAttr(pc, k, times = 1) {
  let p = pc;
  for (let i = 0; i < times; i++) {
    const v = p.attrs[k], cost = attrCost(p, k);
    if (v == null || v >= attrCap(p, k) || p.points < cost) break;
    p = { ...p, points: p.points - cost, attrs: { ...p.attrs, [k]: v + 1 }, spent: { key: p.week?.key, list: [...spentNow(p), { k, cost }] } };
  }
  return p;
}
/** The last step of one attribute taken back, or (no k) everything of this week: each at the price he paid. */
export function undoSpend(pc, k = null) {
  const list = spentNow(pc), last = k ? list.map((x) => x.k).lastIndexOf(k) : -1;
  if (!list.length || (k && last < 0)) return pc;
  const back = k ? [list[last]] : list, attrs = { ...pc.attrs };
  back.forEach((x) => (attrs[x.k] = Math.max(1, attrs[x.k] - 1)));
  return { ...pc, attrs, points: pc.points + back.reduce((t, x) => t + x.cost, 0), spent: { key: pc.week?.key, list: k ? list.filter((_, i) => i !== last) : [] } };
}
/** Spends every point where it helps his position most. */
export function autoSpend(pc) {
  let p = pc;
  const w = ROLE_WEIGHTS[kindOf(pc)];
  for (let i = 0; i < 200; i++) {
    const best = Object.keys(w).filter((k) => p.attrs[k] < attrCap(p, k) && attrCost(p, k) <= p.points).sort((a, b) => w[b] / attrCost(p, b) - (p.attrs[b] - 60) * 0.03 - (w[a] / attrCost(p, a) - (p.attrs[a] - 60) * 0.03))[0];
    if (!best) break;
    p = raiseAttr(p, best);
  }
  return p;
}

/** The perk tiers as his skill tree shows them: [{ level, open, picked, options }] */
export const perkTiers = (pc) => PERK_TIERS.map((t, i) => {
  const mine = t.kinds[lineOf(pc)], opts = mine.filter((id) => !pc.perks.includes(id) || pc.tiers?.[i] === id);
  return { i, level: t.level, open: pc.level >= t.level, picked: pc.tiers?.[i] || null, options: opts.length ? opts : mine };
});
export function pickPerk(pc, tier, id) {
  const t = perkTiers(pc)[tier];
  if (!t || !t.open || t.picked || !t.options.includes(id) || pc.perks.includes(id)) return pc;
  return { ...pc, perks: [...pc.perks, id], tiers: { ...(pc.tiers || {}), [tier]: id } };
}
export const slotsOpen = (pc) => SLOT_LEVELS.filter((l) => pc.level >= l).length;
/** Perks to choose, and places standing empty with something learned to put in them. */
export const perksWaiting = (pc) => {
  const worn = (pc.slots || []).filter(Boolean).length;
  return perkTiers(pc).filter((t) => t.open && !t.picked && t.options.some((o) => !pc.perks.includes(o))).length + Math.max(0, Math.min(slotsOpen(pc), (pc.learned || []).length) - worn);
};

/** Average rating of his last five games (6.8 before he has played). */
export const form = (pc) => {
  const r = (pc.log || []).filter((l) => l.rating).slice(0, 5);
  return r.length ? r.reduce((a, l) => a + l.rating, 0) / r.length : 6.8;
};

/** Followers won or lost: the more he has, the harder the next million (nobody passes about 600 million). */
export const addFans = (pc, d) => Math.max(50, Math.round(pc.followers + (d > 0 ? d / (1 + Math.pow(pc.followers / 3.5e7, 1.15)) : d)));

/** The trait he shows most. */
export const mainTrait = (pc) => TRAIT_IDS.reduce((a, k) => ((pc.traits[k] || 0) > (pc.traits[a] || 0) ? k : a), "pro");
export const shiftTraits = (traits, o = {}) => {
  const t = { ...traits };
  TRAIT_IDS.forEach((k) => o[k] && (t[k] = clamp((t[k] || 0) + o[k], 0, 100)));
  return t;
};

// ── Career numbers ───────────────────────────────────────────────────────────
/** Season line from the squad's own statistics. */
export function seasonLine(state, season = state.currentSeason) {
  const s = myPlayer(state)?.statistics?.[season] || {};
  const n = s.matchRatingCount || 0, own = state.pc?.tally?.[season];
  const more = own ? Object.fromEntries(COUNTED.map((k) => [k, own[k] || 0])) : { won: (s.tackles || 0) + (s.interceptions || 0), keyPasses: s.keyPasses || 0, dribbles: s.successfulDribbles || 0, onTarget: s.shotsOnTarget || 0, conceded: s.goalsAgainst || 0, penSaves: s.penaltySaves || 0 };
  return { ...more, apps: s.appearances || 0, goals: s.goals || 0, assists: s.assists || 0, cleanSheets: s.cleanSheets || 0, motm: s.motm || 0, saves: s.saves || 0, yellow: s.yellowCards || 0, red: s.redCards || 0, minutes: s.minutesPlayed || 0, rating: n ? s.matchRating / n : 0, rated: n };
}
export function careerTotals(state) {
  const st = myPlayer(state)?.statistics || {}, t = { apps: 0, goals: 0, assists: 0, cleanSheets: 0, motm: 0, saves: 0, won: 0, keyPasses: 0, dribbles: 0, onTarget: 0, conceded: 0, penSaves: 0 };
  Object.keys(st).forEach((k) => {
    const l = seasonLine(state, k);
    Object.keys(t).forEach((x) => (t[x] += l[x] || 0));
  });
  const pc = state.pc;
  return { ...t, trophies: (pc.honours || []).filter((h) => h.kind === "trophy").length, caps: pc.nation?.caps || 0, intlGoals: pc.nation?.goals || 0, hats: pc.hats || 0, followers: pc.followers, cash: pc.cash, ovr: overallOf(pc), clubs: new Set((pc.clubs || []).filter((c) => !c.loan).map((c) => c.teamId)).size, seasons: state.currentSeason - (pc.started?.season || 1) + 1, pc };
}

// ── Mail and feed ────────────────────────────────────────────────────────────
let nth = 0;
export function pcMail(state, { id, subject, body, type = "general", data, choices, requiresReply }) {
  const mail = { id: id || `pc_${Date.now()}_${nth++}`, pc: true, subject, body, type, read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), ...(data ? { data } : {}), ...(choices ? { choices, requiresReply: !!requiresReply } : {}) };
  if ((state.mailbox || []).some((m) => m.id === mail.id)) return state;
  return { ...state, mailbox: [mail, ...(state.mailbox || [])].slice(0, 200) };
}
export const post = (pc, state, who, text, tone = "info") => ({ ...pc, feed: [{ who, text, tone, s: state.currentSeason, w: state.currentWeek, n: (pc.feed?.[0]?.n || 0) + 1 }, ...(pc.feed || [])].slice(0, 60) });

export const money = (v) => {
  const a = Math.abs(v || 0), s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e4) return `${s}$${Math.round(a / 1e3)}K`;
  return `${s}$${Math.round(a).toLocaleString("en-US")}`;
};
export const count = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : Math.round(v || 0).toLocaleString("en-US"));
