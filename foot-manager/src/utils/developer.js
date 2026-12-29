/**
 * developer.js — developer mode for a career.
 *
 * Switched on when the career starts (LeagueSelectScreen → "Career set-up");
 * `state.developer = { on, edits, free }`. With it on, Club → Developer
 * (DeveloperScreen) can change everything about the manager's club and its
 * players: money, reputation, board, fans, stadium, buildings, staff,
 * sponsors, the table, and every figure of every senior and academy player.
 *
 *   dispatch({ type: DEV_EDIT, payload: { op, … } })
 *
 * Nothing here runs in a career that was started without it, or while the
 * person isn't Pro (devLocked).
 * `free: true` makes building, hiring and everything else the club pays for cost nothing
 * (clubReducer.pay).
 */
import { proLocked } from "./proStatus";
import { FACILITY_DEFS, STAFF_ROLES, SEAT_TIERS, FLOODLIGHT_OPTIONS, PITCH_OPTIONS } from "./clubSystems";
import { BUILDINGS, STAND_KEYS, STAND_ROOFS, STAND_TYPES, STAND_LENGTHS, MAX_ROWS, MIN_ROWS, MAX_TIERS, FAN_SEGMENT_KEYS, CORNER_KEYS, facilitiesFromGround, fitStand, normalizeStand, recomputeStadium, withTunnel } from "./groundBuilder";
import { candidateFor, staffWage } from "./staffSystem";
import { ratingHalfStars } from "./staffRelativity";
import { playerValue, playerWage, createCustomPlayer, newCreateSalt } from "./customSquad";
import { generateAcademyPlayers, academyCountry } from "./academy";
import { sortStandings } from "./standings";
import { SPONSOR_SLOTS, BRANDS } from "./sponsors";

export const DEV_EDIT = "DEV_EDIT";
export const devOn = (state) => !!state?.developer?.on;
/** Developer mode is part of Pro: a career that has it goes on without Pro, but nothing in it can be edited. */
export const devLocked = () => proLocked();

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = (v, lo, hi) => clamp(Math.round(Number(v) || 0), lo, hi);
const same = (a, b) => a != null && b != null && String(a) === String(b);

export const ATTRS = [
  { k: "pace", label: "Pace", sub: ["movement_acceleration", "movement_sprint_speed"] },
  { k: "shooting", label: "Shooting", sub: ["attacking_finishing", "attacking_volleys", "power_shot_power", "power_long_shots", "mentality_positioning", "mentality_penalties"] },
  { k: "passing", label: "Passing", sub: ["attacking_crossing", "attacking_short_passing", "skill_curve", "skill_fk_accuracy", "skill_long_passing", "mentality_vision"] },
  { k: "dribbling", label: "Dribbling", sub: ["skill_dribbling", "skill_ball_control", "movement_agility", "movement_balance", "movement_reactions", "mentality_composure"] },
  { k: "defending", label: "Defending", sub: ["attacking_heading_accuracy", "mentality_interceptions", "defending_marking_awareness", "defending_standing_tackle", "defending_sliding_tackle"] },
  { k: "physical", label: "Physical", sub: ["power_jumping", "power_stamina", "power_strength", "mentality_aggression"] },
];
const GK_SUB = ["goalkeeping_diving", "goalkeeping_handling", "goalkeeping_kicking", "goalkeeping_positioning", "goalkeeping_reflexes"];

/** Every number of a player the editor can set: [min, max]. */
export const PLAYER_LIMITS = {
  overall: [20, 99], potential: [20, 99], age: [15, 45], value: [0, 500_000_000], wage: [0, 5_000_000], contract: [0, 10], morale: [0, 100], fitness: [1, 100],
  fatigue: [0, 60], injured: [0, 60], suspended: [0, 20], jerseyNumber: [1, 99], heightCm: [150, 215], weightKg: [45, 120], skillMoves: [1, 5], weakFoot: [1, 5], internationalReputation: [1, 5],
  pace: [1, 99], shooting: [1, 99], passing: [1, 99], dribbling: [1, 99], defending: [1, 99], physical: [1, 99],
};
const TEXT = ["name", "fullName", "nationality", "preferredFoot", "position", "originalPositions"];

const shiftKeys = (obj, keys, by) => {
  if (!obj || !by) return obj;
  const out = { ...obj };
  (keys || Object.keys(out)).forEach((k) => {
    if (typeof out[k] === "number") out[k] = clamp(out[k] + by, 1, 99);
  });
  return out;
};

/** A player with `patch` applied; what depends on it follows (attributes with the overall, value with the rating, …). */
export function editPlayer(p, patch = {}) {
  let next = { ...p };
  for (const [k, v] of Object.entries(patch)) {
    if (PLAYER_LIMITS[k]) next[k] = int(v, ...PLAYER_LIMITS[k]);
    else if (TEXT.includes(k)) next[k] = String(v ?? "").trim().slice(0, 40) || p[k];
  }
  // A new overall brings the attributes, the position ratings and the value along
  if (patch.overall != null && next.overall !== p.overall) {
    const by = next.overall - p.overall;
    ATTRS.forEach(({ k }) => {
      if (patch[k] == null && typeof p[k] === "number") next[k] = clamp(p[k] + by, 1, 99);
    });
    next.detailedAttrs = shiftKeys(p.detailedAttrs, p.position === "GK" ? GK_SUB : null, by);
    next.positionRatings = shiftKeys(p.positionRatings, null, by);
    if (patch.potential == null) next.potential = Math.max(next.overall, p.potential || next.overall);
    if (patch.value == null) {
      const at = (o) => playerValue({ overall: o, age: next.age, position: next.position, badges: next.badges });
      next.value = Math.max(25_000, Math.round(((p.value || at(p.overall)) * at(next.overall)) / Math.max(1, at(p.overall))));
    }
    if (next.exactOverall != null) next.exactOverall = next.overall;
  }
  if (next.potential < next.overall) next.potential = next.overall;
  if (p.academyPotential != null) next.academyPotential = Math.max(next.overall, patch.potential != null ? next.potential : p.academyPotential);
  // One attribute: the detailed ones behind it move too
  ATTRS.forEach(({ k, sub }) => {
    if (patch[k] != null && next[k] !== p[k]) next.detailedAttrs = shiftKeys(next.detailedAttrs, sub, next[k] - p[k]);
  });
  if (patch.injured === 0) next = { ...next, injured: 0, injuryType: undefined, injurySeverity: undefined };
  if (patch.position && patch.position !== p.position) next.originalPositions = patch.originalPositions || { GK: "GK", DEF: "CB", MID: "CM", FWD: "ST" }[next.position];
  return next;
}

/** Changes that hit the whole squad at once. */
export const SQUAD_OPS = {
  heal: { label: "Heal everyone", icon: "medkit", patch: () => ({ injured: 0, suspended: 0, fitness: 100, fatigue: 0 }) },
  happy: { label: "Morale to 100", icon: "happy", patch: () => ({ morale: 100 }) },
  contracts: { label: "5-year deals", icon: "document-text", patch: () => ({ contract: 5 }) },
  up: { label: "All +1 OVR", icon: "arrow-up", patch: (p) => ({ overall: (p.overall || 60) + 1 }) },
  down: { label: "All −1 OVR", icon: "arrow-down", patch: (p) => ({ overall: (p.overall || 60) - 1 }) },
  potential: { label: "Reach potential", icon: "trending-up", patch: (p) => ({ overall: Math.max(p.overall || 60, p.potential || 60) }) },
  max: { label: "Everyone 99", icon: "star", patch: () => ({ overall: 99, potential: 99 }) },
  wages: { label: "Fair wages", icon: "cash", patch: (p) => ({ wage: playerWage({ overall: p.overall, age: p.age }) }) },
};

/** Put a building of this type on the map at `level` (0 takes it away). */
function withBuilding(ground, type, level) {
  const def = BUILDINGS[type];
  if (!ground?.plots || !def) return ground;
  const lv = int(level, 0, def.maxLevel);
  const has = ground.plots.find((p) => p.building?.type === type);
  if (has) return { ...ground, plots: ground.plots.map((p) => (p.id === has.id ? { ...p, building: lv ? { ...p.building, level: lv, built: true, work: null } : null } : p)) };
  if (!lv) return ground;
  const spot = ground.plots.find((p) => p.owned && !p.building) || ground.plots.find((p) => !p.building);
  if (!spot) return ground;
  return { ...ground, plots: ground.plots.map((p) => (p.id === spot.id ? { ...p, owned: true, building: { id: `b_${type}_${p.x}_${p.y}_dev`, type, level: lv, built: true, work: null } } : p)) };
}

const withTeam = (s, fn) => ({ ...s, teams: s.teams.map((t) => (same(t.id, s.playerTeam) ? fn(t) : t)) });
const ledger = (s, amount, description) => ({
  ...s,
  finances: [{ id: `fin_dev_${Date.now()}_${s.developer?.edits || 0}`, type: "developer", description, amount, balance: s.teams.find((t) => same(t.id, s.playerTeam))?.budget || 0, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now() }, ...(s.finances || [])].slice(0, 400),
});

const OPS = {
  /** Budget, reputation, names and colours. */
  club(s, { patch = {} }) {
    const before = s.teams.find((t) => same(t.id, s.playerTeam))?.budget || 0;
    const next = withTeam(s, (t) => {
      const n = { ...t };
      if (patch.budget != null) n.budget = int(patch.budget, -500_000_000, 9_999_000_000);
      if (patch.reputation != null) n.reputation = int(patch.reputation, 1, 99);
      ["name", "shortName", "teamColor", "teamAwayColor"].forEach((k) => {
        const v = patch[k] == null ? null : String(patch[k]).trim();
        if (!v) return;
        if (/Color$/.test(k)) {
          if (/^#[0-9a-f]{6}$/i.test(v)) n[k] = v;
        } else n[k] = v.slice(0, k === "shortName" ? 14 : 32);
      });
      if (patch.name) n.displayName = n.name;
      return n;
    });
    const team = next.teams.find((t) => same(t.id, s.playerTeam));
    const named = patch.name ? { ...next, league: (next.league || []).map((e) => (same(e.teamId, s.playerTeam) ? { ...e, name: team.name } : e)), ...(next.world?.teams?.[String(s.playerTeam)] ? { world: { ...next.world, teams: { ...next.world.teams, [String(s.playerTeam)]: { ...next.world.teams[String(s.playerTeam)], name: team.name } } } } : {}) } : next;
    return patch.budget != null && team.budget !== before ? ledger(named, team.budget - before, "Developer: budget set") : named;
  },
  /** Board confidence, helpers' energy, the academy boost, the pitch. */
  office(s, { patch = {} }) {
    const n = { ...s };
    if (patch.trust != null) {
      n.managerTrust = int(patch.trust, 1, 100);
      if (n.managerTrust >= 60) n.jobReview = null;
    }
    if (patch.energy != null && s.calendar) n.calendar = { ...s.calendar, energy: int(patch.energy, 0, 20) };
    if (patch.pitch != null) n.pitch = { ...(s.pitch || {}), condition: int(patch.pitch, 1, 100) };
    return n;
  },
  fans(s, { patch = {} }) {
    if (!s.fans) return s;
    const f = { ...s.fans };
    if (patch.base != null) f.base = int(patch.base, 100, 5_000_000);
    if (patch.followers != null) f.followers = int(patch.followers, 100, 900_000_000);
    if (patch.mood != null) f.segments = Object.fromEntries(FAN_SEGMENT_KEYS.map((k) => [k, { ...(f.segments?.[k] || {}), mood: int(patch.mood, 1, 100) }]));
    FAN_SEGMENT_KEYS.forEach((k) => {
      if (patch[k] != null) f.segments = { ...f.segments, [k]: { ...(f.segments?.[k] || {}), mood: int(patch[k], 1, 100) } };
    });
    return { ...s, fans: f };
  },
  building(s, { type, level }) {
    if (type === "stadium") return { ...s, facilities: { ...s.facilities, stadium: { level: int(level, 1, 10) } } };
    if (!s.ground) return FACILITY_DEFS[type] ? { ...s, facilities: { ...s.facilities, [type]: { level: int(level, 1, FACILITY_DEFS[type].maxLevel) } } } : s;
    const ground = withBuilding(s.ground, type, level);
    return ground === s.ground ? s : { ...s, ground, facilities: facilitiesFromGround(ground, s.facilities) };
  },
  /** Every plot around the ground owned, everything being built finished. */
  finish(s) {
    const done = s.ground?.plots ? { ...s.ground, plots: s.ground.plots.map((p) => (p.building?.work ? { ...p, building: { ...p.building, level: p.building.work.toLevel, built: true, work: null } } : p)) } : s.ground;
    return { ...s, ground: done, ...(done ? { facilities: facilitiesFromGround(done, s.facilities) } : {}) };
  },
  plots: (s) => (s.ground?.plots ? { ...s, ground: { ...s.ground, plots: s.ground.plots.map((p) => ({ ...p, owned: true })) } } : s),
  stand(s, { stand, patch = {} }) {
    const st = s.stadium?.stands?.[stand];
    if (!STAND_KEYS.includes(stand) || !st) return s;
    const cur = normalizeStand(st);
    const tiers = patch.tiers != null ? int(patch.tiers, 1, MAX_TIERS) : cur.tiers || 1;
    const each = patch.rows != null ? int(patch.rows, MIN_ROWS, MAX_ROWS) : null;
    const draft = { ...cur, tiers, rows: Array.from({ length: tiers }, (_, i) => each ?? cur.rows[i] ?? cur.rows[0] ?? MIN_ROWS) };
    if (STAND_ROOFS.some((r) => r.id === patch.roof)) draft.roof = patch.roof;
    if (STAND_TYPES.some((r) => r.id === patch.type)) draft.type = patch.type;
    if (STAND_LENGTHS.some((r) => r.id === patch.length)) draft.length = patch.length;
    return { ...s, stadium: withTunnel(recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, [stand]: fitStand(draft) } })) };
  },
  stadium(s, { patch = {} }) {
    if (!s.stadium) return s;
    let n = { ...s.stadium };
    if (SEAT_TIERS.some((x) => x.id === patch.seatTier)) n.seatTier = patch.seatTier;
    if (FLOODLIGHT_OPTIONS.some((x) => x.id === patch.floodlights)) n.floodlights = patch.floodlights;
    if (PITCH_OPTIONS.some((x) => x.id === patch.pitch)) n.pitch = patch.pitch;
    if (patch.name != null) n.name = String(patch.name).trim().slice(0, 32);
    if (patch.corners != null && n.v === 2) n = recomputeStadium({ ...n, corners: Object.fromEntries(CORNER_KEYS.map((k) => [k, !!patch.corners])) });
    return { ...s, stadium: n };
  },
  staff(s, { role, patch = {} }) {
    if (!STAFF_ROLES[role]) return s;
    if (patch.remove) {
      const staff = { ...(s.staff || {}) };
      delete staff[role];
      return { ...s, staff };
    }
    const rep = s.teams.find((t) => same(t.id, s.playerTeam))?.reputation ?? 60;
    const m = s.staff?.[role] || { ...candidateFor(role, rep), morale: 75, hiredSeason: s.currentSeason, hiredWeek: s.currentWeek };
    const n = { ...m };
    if (patch.rating != null) {
      // (stars, sub-skills and the rating elsewhere follow: staffRelativity.js)
      n.rating = int(patch.rating, 40, 99);
      n.wage = staffWage(role, n.rating);
      if (!Number.isFinite(m.ability)) {
        // (someone just taken on here has nothing yet to work the stars out from)
        const stars = ratingHalfStars(n.rating), all = (o, v) => Object.fromEntries(Object.keys(o || {}).map((k) => [k, v]));
        Object.assign(n, { stars, sub: all(m.sub, stars), shownRange: [stars, stars], subRanges: all(m.subRanges, [stars, stars]) });
      }
    }
    if (patch.wage != null) n.wage = int(patch.wage, 0, 5_000_000);
    if (patch.contract != null) n.contract = int(patch.contract, 1, 10);
    if (patch.morale != null) n.morale = int(patch.morale, 1, 100);
    if (patch.age != null) n.age = int(patch.age, 20, 80);
    if (patch.name) n.name = String(patch.name).trim().slice(0, 32) || n.name;
    return { ...s, staff: { ...(s.staff || {}), [role]: n } };
  },
  sponsor(s, { slot, patch = {} }) {
    const def = SPONSOR_SLOTS.find((x) => x.id === slot);
    if (!def) return s;
    const rest = (s.sponsors || []).filter((d) => d.slot !== slot);
    if (patch.remove) return { ...s, sponsors: rest };
    const old = (s.sponsors || []).find((d) => d.slot === slot);
    const brand = BRANDS[Math.abs(String(slot).length * 7 + rest.length) % BRANDS.length];
    const deal = old || { id: `dev_${slot}`, slot, name: brand[0], color: brand[1], pay: def.pay, amount: 100_000, seasons: 3, seasonsLeft: 3, personality: "friendly", structure: "standard" };
    return {
      ...s,
      sponsors: [...rest, { ...deal, ...(patch.amount != null ? { amount: int(patch.amount, 0, 50_000_000) } : {}), ...(patch.name ? { name: String(patch.name).trim().slice(0, 28) } : {}), ...(patch.seasonsLeft != null ? { seasonsLeft: int(patch.seasonsLeft, 1, 10) } : {}) }],
      sponsorOffers: (s.sponsorOffers || []).filter((o) => o.slot !== slot),
    };
  },
  player: (s, { id, patch }) => withTeam(s, (t) => ({ ...t, players: t.players.map((p) => (same(p.id, id) ? editPlayer(p, patch) : p)) })),
  squad(s, { what }) {
    const op = SQUAD_OPS[what];
    return op ? withTeam(s, (t) => ({ ...t, players: t.players.map((p) => editPlayer(p, op.patch(p))) })) : s;
  },
  addPlayer(s, { spec = {} }) {
    const team = s.teams.find((t) => same(t.id, s.playerTeam));
    const p = createCustomPlayer({ name: spec.name || "New Player", role: "CM", overall: 70, age: 21, ...spec }, { id: newCreateSalt() });
    const used = new Set((team?.players || []).map((x) => x.jerseyNumber));
    let n = 2;
    while (used.has(n) && n < 99) n++;
    const joined = { ...p, contract: 5, morale: 80, fitness: 100, jerseyNumber: n, teamId: s.playerTeam, teamName: team?.name, squadSource: undefined, squadPrice: undefined, teamHistory: [{ teamId: s.playerTeam, teamName: team?.name || "", startSeason: s.currentSeason, startWeek: s.currentWeek, teamColor: team?.teamColor || "", teamLogoUrl: team?.teamLogoUrl || "" }] };
    return withTeam(s, (t) => ({ ...t, players: [...t.players, joined] }));
  },
  // (a side needs eleven players: the last ones stay)
  removePlayer: (s, { id }) => withTeam(s, (t) => (t.players.length <= 11 ? t : { ...t, players: t.players.filter((p) => !same(p.id, id)), ...(t.savedLineup ? { savedLineup: null } : {}) })),
  kid: (s, { id, patch }) => withTeam(s, (t) => ({ ...t, academyPlayers: (t.academyPlayers || []).map((p) => (same(p.id, id) ? editPlayer(p, patch) : p)) })),
  kids(s, { what }) {
    return withTeam(s, (t) => ({
      ...t,
      academyPlayers: (t.academyPlayers || []).map((p) => editPlayer(p, what === "potential" ? { potential: 95 } : what === "grow" ? { overall: Math.min(p.academyPotential || p.potential || 80, p.overall + 5) } : what === "age" ? { age: Math.min(18, (p.age || 15) + 1) } : {})),
    }));
  },
  addKid(s) {
    const kids = generateAcademyPlayers(1, 10, { nationality: academyCountry(s) });
    return withTeam(s, (t) => ({ ...t, academyPlayers: [...(t.academyPlayers || []), ...kids.map((p) => ({ ...p, teamId: t.id, teamName: t.name, joinedSeason: s.currentSeason }))] }));
  },
  removeKid: (s, { id }) => withTeam(s, (t) => ({ ...t, academyPlayers: (t.academyPlayers || []).filter((p) => !same(p.id, id)) })),
  /** The club's own line in the league table. */
  table(s, { patch = {} }) {
    const rows = (s.league || []).map((e) => {
      if (!same(e.teamId, s.playerTeam)) return e;
      const n = { ...e };
      ["won", "drawn", "lost", "goalsFor", "goalsAgainst"].forEach((k) => {
        if (patch[k] != null) n[k] = int(patch[k], 0, 400);
      });
      n.played = n.won + n.drawn + n.lost;
      n.points = patch.points != null ? int(patch.points, 0, 200) : n.won * 3 + n.drawn;
      n.goalDifference = n.goalsFor - n.goalsAgainst;
      return n;
    });
    return { ...s, league: sortStandings(rows) };
  },
  free: (s, { on }) => ({ ...s, developer: { ...s.developer, free: !!on } }),
};

export function devReducer(state, action) {
  if (!devOn(state) || devLocked() || !state.playerTeam) return state;
  const { op, ...payload } = action.payload || {};
  if (!OPS[op]) return state;
  const next = OPS[op](state, payload);
  if (next === state) return state;
  return { ...next, developer: { ...next.developer, edits: (state.developer?.edits || 0) + 1 } };
}
