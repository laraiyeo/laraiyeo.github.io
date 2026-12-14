/**
 * staffSystem.js — staff skill levels, wages, contracts, courses and the
 * concrete gameplay effects of each role.
 *
 * state.staff keeps its legacy shape ({ [role]: { id, name, rating, wage,
 * contract } }) so existing consumers (training, match engine, injuries)
 * keep reading `rating`. Skill is shown as 1–5 stars derived from rating.
 */
import { STAFF_ROLES, staffStars, getScoutAccuracy, getFacilityLevel } from "./clubSystems";

export { staffStars, getScoutAccuracy };

export const STAFF_GROUPS = [
  { title: "Coaching", roles: ["headCoach", "assistantManager", "attackCoach", "defenceCoach", "goalkeepingCoach", "fitnessCoach", "analyst"] },
  { title: "Medical & Youth", roles: ["physio", "youthCoach", "scout"] },
  { title: "Business & Ground", roles: ["financialManager", "commercialManager", "stadiumManager", "groundsman"] },
];

const FIRST = ["Marco", "Diego", "Andre", "Luis", "Stefan", "Pavel", "Yuki", "Omar", "Rafael", "Tomas", "Nils", "Ivan", "Karim", "Sven", "Hugo", "Mateo", "Ron", "Dennis", "Gary", "Alan", "Sam", "Joe", "Ruth", "Maria", "Ana", "Lena", "Sofia", "Claire"];
const LAST = ["Rossi", "Silva", "Kovac", "Muller", "Novak", "Tanaka", "Haddad", "Costa", "Berg", "Petrov", "Larsen", "Moreau", "Fischer", "Duarte", "Ibrahim", "Vidal", "Hughes", "Walsh", "Okafor", "Brennan", "Lindqvist", "Ferreira"];

export const staffWage = (role, rating) => {
  const base = STAFF_ROLES[role]?.baseWage || 20_000;
  return Math.round((base * (0.3 + Math.pow(Math.max(0, rating - 40) / 59, 1.5) * 1.6)) / 100) * 100;
};

export const hireFee = (c) => Math.round((c?.wage || 0) * 4);
export const severance = (m) => Math.round((m?.wage || 0) * 2 * Math.max(1, m?.contract || 1));
export const courseCost = (m) => Math.round((m?.wage || 0) * 6 * Math.max(1, staffStars(m?.rating)));
export const COURSE_COOLDOWN = 10;

const absWeek = (state) => (state.currentSeason || 1) * 60 + (state.currentWeek || 1);

export function canTakeCourse(state, m) {
  if (!m) return "No one in this role";
  if ((m.rating || 0) >= 99) return "Already world class";
  if (m.lastCourse && absWeek(state) - m.lastCourse < COURSE_COOLDOWN) return `Back on a course in ${COURSE_COOLDOWN - (absWeek(state) - m.lastCourse)} weeks`;
  return null;
}

export function candidateFor(role, rep = 60) {
  const bias = (rep - 65) * 0.35;
  const rating = Math.max(40, Math.min(97, Math.round(40 + Math.pow(Math.random(), 1.25) * 52 + bias + (Math.random() - 0.5) * 6)));
  return {
    id: `staff_${role}_${Date.now()}_${Math.floor(Math.random() * 99999)}`,
    role,
    name: `${FIRST[Math.floor(Math.random() * FIRST.length)]} ${LAST[Math.floor(Math.random() * LAST.length)]}`,
    rating,
    wage: Math.round(staffWage(role, rating) * (0.88 + Math.random() * 0.24)),
    contract: 1 + Math.floor(Math.random() * 4),
    age: 32 + Math.floor(Math.random() * 30),
  };
}

/** A market with at least one candidate per role plus extras. */
export function generateMarket(state, count = 18) {
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const rep = team?.reputation ?? 60;
  const roles = Object.keys(STAFF_ROLES);
  const out = roles.map((r) => candidateFor(r, rep));
  while (out.length < count) out.push(candidateFor(roles[Math.floor(Math.random() * roles.length)], rep));
  return out;
}

export const renewTerms = (m) => ({ wage: Math.round(staffWage(m.role, m.rating) * 1.05), contract: 3, fee: Math.round(staffWage(m.role, m.rating) * 2) });

/** Strength bonus for the live engine from the coaching staff. */
export function getMatchPrepBoost(state) {
  const r = (k) => state.staff?.[k]?.rating || 0;
  return r("headCoach") * 0.03 + r("assistantManager") * 0.015 + r("analyst") * 0.012;
}

/** Human-readable list of what the current staff is doing for the club. */
export function staffEffects(state) {
  const st = (k) => staffStars(state.staff?.[k]?.rating || 0);
  return [
    { key: "training", label: "Training gains", value: `+${Math.round(((state.staff?.headCoach?.rating || 0) / 220) * 100 + (st("attackCoach") + st("defenceCoach") + st("goalkeepingCoach")) * 4)}%`, icon: "barbell" },
    { key: "injury", label: "Injury recovery", value: `${st("physio") * 8}% faster`, icon: "medkit" },
    { key: "scout", label: "Scouting accuracy", value: `${Math.round(getScoutAccuracy(state) * 100)}%`, icon: "search" },
    { key: "youth", label: "Youth intake", value: `+${st("youthCoach")} potential`, icon: "school" },
    { key: "prep", label: "Match preparation", value: `+${getMatchPrepBoost(state).toFixed(1)}`, icon: "analytics" },
    { key: "sponsor", label: "Sponsor offers", value: `+${st("commercialManager") * 6}%`, icon: "megaphone" },
    { key: "pitch", label: "Pitch condition", value: st("groundsman") >= 4 ? "Immaculate" : st("groundsman") >= 2 ? "Good" : "Patchy", icon: "leaf" },
    { key: "matchday", label: "Matchday revenue", value: `+${st("stadiumManager") * 4}%`, icon: "ticket" },
  ];
}

const ageFactor = (age) => (age <= 21 ? 1.3 : age <= 24 ? 1 : age <= 28 ? 0.6 : age <= 31 ? 0.3 : 0.1);
const UNIT = {
  attackCoach: { pos: ["FWD", "MID"], attrs: ["shooting", "dribbling", "passing"] },
  defenceCoach: { pos: ["DEF"], attrs: ["defending", "physical"] },
  goalkeepingCoach: { pos: ["GK"], attrs: ["defending", "physical"] },
};

/**
 * Weekly specialist-coach development, physio recovery and training-pitch
 * bonus for the manager's team. Returns { teams, improved: [names] }.
 */
export function applyStaffWeek(state, { trainingPitch = 0, rng = Math.random } = {}) {
  const team = state.teams.find((t) => t.id === state.playerTeam);
  if (!team) return { teams: state.teams, improved: [], healed: [] };
  const improved = [];
  const healed = [];
  const physio = staffStars(state.staff?.physio?.rating || 0);
  const medical = getFacilityLevel(state.facilities, "medicalCentre");
  const players = team.players.map((p) => {
    let next = p;
    if (p.injured > 1 && rng() < physio * 0.07 + medical * 0.01) {
      next = { ...next, injured: p.injured - 1 };
      healed.push(p.name);
    }
    if (p.injured || p.loanedOut) return next;
    let chance = trainingPitch * 0.008;
    let attrs = ["pace", "physical", "passing"];
    Object.entries(UNIT).forEach(([role, u]) => {
      if (!u.pos.includes(p.position)) return;
      const s = staffStars(state.staff?.[role]?.rating || 0);
      if (s) {
        chance += s * 0.014;
        attrs = u.attrs;
      }
    });
    chance *= ageFactor(p.age || 25);
    const pot = p.potential || p.overall;
    if (chance > 0 && p.overall < pot && rng() < chance) {
      const a = attrs[Math.floor(rng() * attrs.length)];
      next = { ...next, [a]: Math.min(99, (p[a] || 50) + 1) };
      if (rng() < 0.25) {
        next.overall = Math.min(pot, p.overall + 1);
        improved.push(p.name);
      }
    }
    return next;
  });
  return { teams: state.teams.map((t) => (t.id === team.id ? { ...t, players } : t)), improved, healed };
}

/** Youth Coach lifts the potential of a fresh intake. */
export function boostIntake(prevTeam, team, stars) {
  if (!stars || !team) return team;
  const old = new Set((prevTeam?.academyPlayers || []).map((p) => p.id));
  return {
    ...team,
    academyPlayers: (team.academyPlayers || []).map((p) =>
      old.has(p.id) ? p : { ...p, potential: Math.min(88, (p.potential || 50) + stars), academyPotential: Math.min(88, (p.academyPotential || p.potential || 50) + stars), proPotential: Math.min(95, (p.proPotential || 60) + stars), youthCoachBoost: stars },
    ),
  };
}
