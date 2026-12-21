/**
 * retirement.js — veterans hang up their boots, and come back as regens.
 *
 *   • From 34, every New Year (aging.js) a player may decide this season is
 *     his last: the chance rises with age and falls with his overall (a
 *     34-year-old still at 85 rarely stops; a 37-year-old at 68 usually does).
 *     He is flagged `retiring = { year, season }` and finishes the season.
 *     The manager gets a mail when one of his players announces it.
 *   • At the season rollover (after the awards, once loans are back) every
 *     flagged player retires. The manager gets a mail for each of his. AI
 *     clubs sign a like-for-like replacement so squads don't erode.
 *   • A retired player "comes back" after a season away: a regen with his
 *     name, nationality and position, aged 18-21, a much lower overall
 *     (45-62, from his peak) and a potential related to that peak, waits in
 *     state.pendingRegens for one season and enters the free-agent pool
 *     (state.freeAgents) that the transfer market lists at the rollover after
 *     that (retired after season 5 → away in season 6 → back for season 7).
 *     His old id goes on state.retiredIds so the database-built market stops
 *     listing him. The manager hears when one of his old players is back.
 *   • Free agents (released veterans in the pool) retire the same way.
 *   • The rest of the world (database players) ages and retires through
 *     worldPlayers.js on the same rules.
 *
 * Saves stay bounded: the pool keeps unsigned regens for two seasons (at most
 * FREE_AGENT_CAP), retiredIds the last RETIRED_IDS_CAP ids. Old saves have
 * neither field: both default to empty.
 */

export const RETIRE_FROM_AGE = 34;
export const FREE_AGENT_CAP = 80;
export const RETIRED_IDS_CAP = 600;
/** Seasons an unsigned regen stays in the pool before he signs abroad. */
export const FREE_AGENT_SEASONS = 2;
/** Seasons a retiree is away before his regen appears (1: he misses one full season). */
export const REGEN_GAP_SEASONS = 1;
export const PENDING_REGEN_CAP = 200;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rndInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];

/** Chance a player of this age and level decides this season is his last. */
export function retirementChance(age, overall = 70) {
  const a = Number(age) || 0;
  if (a < RETIRE_FROM_AGE) return 0;
  if (a >= 40) return 1;
  const base = { 34: 0.16, 35: 0.3, 36: 0.46, 37: 0.6, 38: 0.74, 39: 0.86 }[a] ?? 0.86;
  // Good players keep going: 85 OVR roughly halves it, 65 adds a quarter
  const level = clamp(1 - ((overall || 70) - 74) * 0.045, 0.3, 1.5);
  return clamp(base * level, 0, 0.97);
}

const snap = (p) => ({ id: p.id, name: p.name, position: p.position, overall: p.overall, age: p.age });

const mail = (state, m) => ({
  read: false,
  week: state.currentWeek || 1,
  season: state.currentSeason,
  timestamp: Date.now(),
  type: "dynamics",
  ...m,
});

/** Can this player retire from this club now? (Loanees belong to their parent club.) */
const canRetire = (p) => p && !p.isLoan;

/**
 * Roll the New Year retirement decisions (players already aged for `year`).
 * The manager is told about his own players.
 */
export function rollRetirements(state, { year, rng = Math.random } = {}) {
  const announced = [];
  const teams = (state.teams || []).map((t) => {
    if (t.guest) return t;
    let changed = false;
    const players = (t.players || []).map((p) => {
      if (!canRetire(p) || p.retiring || (p.age || 0) < RETIRE_FROM_AGE) return p;
      if (rng() >= retirementChance(p.age, p.overall)) return p;
      changed = true;
      const next = { ...p, retiring: { year, season: state.currentSeason } };
      if (t.id === state.playerTeam) announced.push(next);
      return next;
    });
    return changed ? { ...t, players } : t;
  });
  if (!announced.length) return { ...state, teams };
  const now = Date.now();
  const mails = announced.map((p, i) =>
    mail(state, {
      id: `mail_retire_intent_${p.id}_${year}`,
      subject: `${p.name} to retire at the end of the season`,
      body: `${p.name} (${p.age}, ${p.position}, ${p.overall} OVR) has told the club that this will be his last season as a professional. He will see the campaign out with us and retire when it ends.`,
      playerId: p.id,
      timestamp: now + i,
      data: { kind: "retirement", phase: "intent", player: snap(p), year },
    }),
  );
  return { ...state, teams, mailbox: [...mails, ...(state.mailbox || [])] };
}

/** Transfer value of a regen: modest, with a premium for potential. */
export function regenValue(overall, potential) {
  const o = overall || 50;
  const base = o <= 50 ? 150000 : 150000 * Math.pow(1.17, o - 50);
  return Math.round((base * (1 + Math.max(0, (potential || o) - o) * 0.03)) / 1000) * 1000;
}

/** His best level: potential never drops below a player's overall, so it carries the peak. */
export const peakOf = (p) => Math.max(p?.peakOverall || 0, p?.potential || 0, p?.overall || 0);

/**
 * The player reborn: same name, nationality and position, 18-21, much
 * weaker, with a potential related to his old peak. A clean record (no
 * stats, awards or club history) and a link back (`formerOf`).
 */
export function makeRegen(p, { year, season, club, rng = Math.random } = {}) {
  const peak = peakOf(p);
  const overall = clamp(Math.round(45 + (peak - 60) * 0.42 + rndInt(rng, -3, 3)), 45, 62);
  const potential = clamp(Math.round(peak - 6 + rndInt(rng, -4, 4)), overall + 6, 95);
  const ratio = overall / Math.max(1, p.overall || overall);
  const attrs = {};
  ATTRS.forEach((k) => {
    const v = p[k] ?? 50;
    const youth = k === "pace" || k === "physical" ? 3 : 0;
    attrs[k] = clamp(Math.round(v * ratio) + youth + rndInt(rng, -2, 2), 20, 99);
  });
  const value = regenValue(overall, potential);
  return {
    id: `${p.id}_r${year}`,
    name: p.name,
    ...(p.fullName ? { fullName: p.fullName } : {}),
    position: p.position || "MID",
    originalPositions: p.originalPositions || "",
    // His old role profile, shifted down to the new level by positionRating's drift
    positionRatings: p.positionRatings || {},
    nationality: p.nationality || "",
    preferredFoot: p.preferredFoot || "Right",
    heightCm: p.heightCm || 180,
    weightKg: p.weightKg || 75,
    skillMoves: p.skillMoves || 2,
    weakFoot: p.weakFoot || 3,
    age: 18 + rndInt(rng, 0, 3),
    overall,
    exactOverall: overall,
    potential,
    ...attrs,
    value,
    wage: Math.max(1000, Math.round((value * 0.004) / 100) * 100),
    contract: 0,
    morale: 75,
    fitness: 100,
    fatigue: 0,
    suspended: 0,
    suspensionAge: 0,
    injured: 0,
    yellowCardAccumulation: 0,
    playerFaceUrl: "",
    teamId: null,
    teamName: "Free agent",
    teamHistory: [],
    regen: true,
    formerOf: { id: p.id, name: p.name, peak, retiredYear: year, retiredSeason: season, club: club || null, age: p.age },
  };
}

const lineupWithout = (lu, gone) => {
  if (!lu || typeof lu !== "object") return lu;
  const out = { ...lu };
  if (Array.isArray(lu.slots)) out.slots = lu.slots.map((s) => (s && gone.has(String(s.playerId)) ? { ...s, playerId: null } : s));
  if (Array.isArray(lu.substitutes)) out.substitutes = lu.substitutes.filter((id) => !gone.has(String(id)));
  if (lu.starting11 && typeof lu.starting11 === "object" && !Array.isArray(lu.starting11)) {
    out.starting11 = Object.fromEntries(Object.entries(lu.starting11).filter(([, id]) => !gone.has(String(id))));
  } else if (Array.isArray(lu.starting11)) out.starting11 = lu.starting11.filter((id) => !gone.has(String(id)));
  return out;
};

/** A club after some of its players retired: captain, takers and saved line-up cleaned. */
function teamWithout(t, gone) {
  const players = (t.players || []).filter((p) => !gone.has(String(p.id)));
  const next = { ...t, players };
  ["captain", "viceCaptain", "penaltyTaker", "freeKickTaker", "cornerTaker"].forEach((k) => {
    if (t[k] != null && gone.has(String(t[k]))) next[k] = null;
  });
  if (t.savedLineup) next.savedLineup = lineupWithout(t.savedLineup, gone);
  return next;
}

/**
 * Season rollover: everyone flagged `retiring` stops. Regens join the free
 * agents, the manager is told about his own retirees, AI clubs sign a
 * replacement of similar level.
 * @param opts.makePlayer (position, [lo, hi]) => player, for AI replacements
 */
export function retireAtSeasonEnd(state, { rng = Math.random, makePlayer } = {}) {
  const season = state.currentSeason;
  const year = Number(state.lastAgedYear) || null;
  const regens = [];
  const mineRetired = [];
  const retiredIds = [];
  const teams = (state.teams || []).map((t) => {
    if (t.guest) return t;
    const leaving = (t.players || []).filter((p) => p.retiring && canRetire(p));
    if (!leaving.length) return t;
    const gone = new Set(leaving.map((p) => String(p.id)));
    let next = teamWithout(t, gone);
    leaving.forEach((p) => {
      const regen = makeRegen(p, { year: p.retiring?.year || year || season, season, club: t.name || t.displayName || null, rng });
      regens.push(regen);
      retiredIds.push(String(p.id));
      if (t.id === state.playerTeam) mineRetired.push({ p, regen });
    });
    // AI clubs replace each retiree with a player of similar level, so a
    // league doesn't slowly empty out
    if (t.id !== state.playerTeam && typeof makePlayer === "function") {
      const fresh = leaving.map((p, i) => {
        const ovr = p.overall || 60;
        const np = makePlayer(p.position || "MID", [Math.max(40, ovr - 6), Math.max(41, ovr)]);
        const history = { teamId: t.id, teamName: t.name || t.displayName, teamColor: t.teamColor || "", teamLogoUrl: t.teamLogoUrl || "", startSeason: season + 1, startWeek: 1 };
        return {
          ...np,
          id: `rep_${p.id}_s${season}_${i}`,
          age: 22 + rndInt(rng, 0, 7),
          potential: Math.max(np.overall, np.potential || 0),
          teamId: t.id,
          teamName: history.teamName,
          teamColor: history.teamColor,
          teamHistory: [history],
          replacementFor: p.id,
        };
      });
      next = { ...next, players: [...next.players, ...fresh] };
    }
    return next;
  });
  // Veterans without a club (released players in the pool) can call it a day too
  const keptFree = [];
  for (const p of Array.isArray(state.freeAgents) ? state.freeAgents : []) {
    if (p && !p.regen && (p.age || 0) >= RETIRE_FROM_AGE && rng() < retirementChance(p.age, p.overall)) {
      regens.push(makeRegen(p, { year: year || season, season, club: p.released?.club || null, rng }));
      retiredIds.push(String(p.id));
    } else keptFree.push(p);
  }
  const returnSeason = season + 1 + REGEN_GAP_SEASONS;
  const now = Date.now();
  const mails = mineRetired.map(({ p, regen }, i) => ({
    id: `mail_retired_${p.id}_${season}`,
    subject: `${p.name} has retired`,
    body: `${p.name} has played his last game and retired from professional football at ${p.age}. Thank you for everything.\n\nAfter a season away from the game, a young ${regen.name} (${regen.position}) is expected to turn up on the transfer market as a free agent in season ${returnSeason}.`,
    type: "dynamics",
    playerId: p.id,
    data: { kind: "retirement", phase: "retired", player: snap(p), regen: snap(regen), regenId: regen.id, returnSeason },
    read: false,
    week: 1,
    season: season + 1,
    timestamp: now + i,
  }));
  const mineIds = new Set(mineRetired.map(({ p }) => String(p.id)));
  const waiting = regens.map((r) => ({ ...r, formerOf: { ...r.formerOf, returnSeason, mine: mineIds.has(String(r.formerOf?.id)) || undefined } }));
  // Last time's retirees whose season away is over join the pool now
  const pending = [...waiting, ...(Array.isArray(state.pendingRegens) ? state.pendingRegens : [])];
  const back = pending.filter((r) => (r.formerOf?.returnSeason ?? 0) <= season + 1);
  const still = pending.filter((r) => (r.formerOf?.returnSeason ?? 0) > season + 1).slice(0, PENDING_REGEN_CAP);
  const backMails = back
    .filter((r) => r.formerOf?.mine)
    .map((r, i) => ({
      id: `mail_regen_back_${r.id}`,
      subject: `${r.name} is back`,
      body: `Remember ${r.name}? A ${r.age}-year-old ${r.name} (${r.position}, ${r.overall} OVR, potential ${r.potential}) has turned up on the transfer market as a free agent, a season after ${r.formerOf.name} retired from the club.`,
      type: "dynamics",
      playerId: r.id,
      data: { kind: "retirement", phase: "regen", regen: snap(r), regenId: r.id, formerId: r.formerOf.id },
      read: false,
      week: 1,
      season: season + 1,
      timestamp: now + mails.length + i,
    }));
  if (!regens.length && !back.length && keptFree.length === (state.freeAgents || []).length) return pruneFreeAgents(state.teams === teams ? state : { ...state, teams }, season);
  const s = {
    ...state,
    teams,
    freeAgents: [...back.map((r) => ({ ...r, formerOf: { ...r.formerOf, mine: undefined } })), ...keptFree],
    pendingRegens: still,
    retiredIds: [...retiredIds, ...(Array.isArray(state.retiredIds) ? state.retiredIds : [])].slice(0, RETIRED_IDS_CAP),
    mailbox: [...mails, ...backMails, ...(state.mailbox || [])],
  };
  return pruneFreeAgents(s, season);
}

/** Unsigned regens sign abroad after FREE_AGENT_SEASONS; the pool never exceeds FREE_AGENT_CAP. */
export function pruneFreeAgents(state, season = state.currentSeason) {
  if (!Array.isArray(state.freeAgents)) return state;
  const kept = state.freeAgents
    // Regens and released players (contracts.js) sign abroad after FREE_AGENT_SEASONS
    // (a regen's time counts from the season he's back for; older saves from his retirement)
    .filter((p) => p && (p.formerOf?.retiredSeason == null || (p.formerOf.returnSeason != null ? season + 1 - p.formerOf.returnSeason : season - p.formerOf.retiredSeason) < FREE_AGENT_SEASONS))
    .filter((p) => p.released?.season == null || season - p.released.season < FREE_AGENT_SEASONS)
    .slice(0, FREE_AGENT_CAP);
  return kept.length === state.freeAgents.length ? state : { ...state, freeAgents: kept };
}

/** Remove a signed free agent from the pool (BUY_PLAYER, loans). */
export function withoutFreeAgent(state, id) {
  const list = state?.freeAgents;
  if (!Array.isArray(list) || !list.some((p) => String(p.id) === String(id))) return state;
  return { ...state, freeAgents: list.filter((p) => String(p.id) !== String(id)) };
}

/** The free agents as transfer-market entries (TransferScreen). */
export function marketFreeAgents(state) {
  return (Array.isArray(state?.freeAgents) ? state.freeAgents : []).map((p) => ({
    ...p,
    teamId: null,
    teamName: "Free agent",
    teamColor: "",
    teamLogoUrl: "",
  }));
}

/** Has this (database) player retired? For filtering the market. */
export function retiredIdSet(state) {
  return new Set((Array.isArray(state?.retiredIds) ? state.retiredIds : []).map(String));
}
