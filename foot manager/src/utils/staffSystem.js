/**
 * staffSystem.js — staff skill levels, wages, contracts, courses and the
 * concrete gameplay effects of each role.
 *
 * state.staff keeps its legacy shape ({ [role]: { id, name, rating, wage,
 * contract } }) so existing consumers (training, match engine, injuries)
 * keep reading `rating`. Skill is shown as 1–5 stars derived from rating.
 */
import { STAFF_ROLES, staffStars, halfStars, getScoutAccuracy, getFacilityLevel } from "./clubSystems";

export { staffStars, halfStars, getScoutAccuracy };

export const STAFF_GROUPS = [
  { title: "Coaching", roles: ["headCoach", "assistantManager", "attackCoach", "defenceCoach", "goalkeepingCoach", "fitnessCoach", "analyst"] },
  { title: "Medical & Youth", roles: ["physio", "youthCoach", "scout"] },
  { title: "Business & Ground", roles: ["financialManager", "commercialManager", "stadiumManager", "groundsman"] },
  { title: "Office & Community", roles: ["pa", "secretary", "mediaOfficer", "welfareOfficer"] },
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
  const base = {
    id: `staff_${role}_${Date.now()}_${Math.floor(Math.random() * 99999)}`,
    role,
    name: `${FIRST[Math.floor(Math.random() * FIRST.length)]} ${LAST[Math.floor(Math.random() * LAST.length)]}`,
    rating,
    wage: Math.round(staffWage(role, rating) * (0.88 + Math.random() * 0.24)),
    contract: 1 + Math.floor(Math.random() * 4),
    age: 32 + Math.floor(Math.random() * 30),
  };
  return enrichCandidate(base);
}

// ─────────────────────────────────────────────────────────────────────────────
// Hiring by interview (Local Hero): shortlists show a star RANGE, an
// interview reveals the truth, and you get one offer.
// ─────────────────────────────────────────────────────────────────────────────

export const SUBSTATS = {
  headCoach: [["coaching", "Coaching", "How much better the team plays"], ["manManagement", "Man-management", "Keeps the dressing room happy"]],
  assistantManager: [["tactics", "Tactics", "Reads the game from the bench"], ["coaching", "Coaching", "Takes sessions when the boss can't"]],
  scout: [["eye", "Eye for a player", "True reads and bargains"], ["contacts", "Contacts", "How many targets they find"]],
  fitnessCoach: [["conditioning", "Conditioning", "Legs in the last ten minutes"], ["recovery", "Recovery", "Fresh again by the weekend"]],
  physio: [["treatment", "Treatment", "Gets people back sooner"], ["prevention", "Prevention", "Fewer knocks in the first place"]],
  financialManager: [["prudence", "Prudence", "Spots trouble before it comes"], ["negotiation", "Negotiation", "Better rates from the bank"]],
  youthCoach: [["development", "Development", "How fast the kids improve"], ["trials", "Trials", "Picks the right ones at trial days"]],
  attackCoach: [["coaching", "Coaching", "Finishing and movement"], ["motivation", "Motivation", "Players stay keen"]],
  defenceCoach: [["coaching", "Coaching", "Shape and tackling"], ["motivation", "Motivation", "Players stay keen"]],
  goalkeepingCoach: [["coaching", "Coaching", "Handling and positioning"], ["motivation", "Motivation", "Keepers stay keen"]],
  analyst: [["analysis", "Analysis", "Finds the opponent's weak spot"], ["presentation", "Presentation", "Players actually listen"]],
  commercialManager: [["selling", "Selling", "How often the deals come"], ["network", "Network", "How big the firms are"]],
  groundsman: [["graft", "Graft", "Recovery from hard work alone, budget or not"], ["knowhow", "Know-how", "How far the budget goes, and what kit they ask for"]],
  stadiumManager: [["operations", "Operations", "Queues and stewarding"], ["hospitality", "Hospitality", "Matchday spend per head"]],
  pa: [["organising", "Organising", "Event picking and keeping helpers fresh"], ["fundraising", "Fundraising", "Money per event"]],
  mediaOfficer: [["reach", "Reach", "Follower growth"], ["polish", "Polish", "The club's good name"]],
  secretary: [["paperwork", "Paperwork", "Mix-ups with the forms"], ["stewarding", "Stewarding", "Matchday staffing costs"]],
  welfareOfficer: [["community", "Community", "Families and the town"], ["care", "Care", "Keeps the volunteers going"]],
};

const BACKGROUNDS = {
  default: ["Came up through the lower leagues", "Ex-pro with a notebook", "University graduate", "Twenty years at one club", "Worked abroad", "Groundhopper with opinions"],
  commercialManager: ["Ex-agency salesman", "Brand manager at a brewery", "Ran a local business network"],
  mediaOfficer: ["Photography student", "Ran a fan channel", "Local radio presenter"],
  pa: ["Charity fundraiser", "Events planner", "Ran a wedding venue"],
  secretary: ["Retired civil servant", "County FA volunteer", "Fixtures secretary for a Sunday league"],
  welfareOfficer: ["Youth worker", "Teacher", "Runs the food bank"],
  groundsman: ["Greenkeeper at a golf club", "Third-generation groundsman", "Cricket groundsman"],
};
const FLAVOUR = [
  "Asked about the club's history and seemed genuinely moved by it.",
  "Spent the whole interview on what the club could be in five years.",
  "Wanted to know exactly who'd be above them and who'd be below.",
  "Came with a folder of ideas and a list of questions.",
  "Talked a lot about money. Then talked about it again.",
  "Quiet, but every answer was the right one.",
];
export const CHARACTERS = {
  Loyal: { desc: "Once they're in, they're in.", poach: 0.4, wants: ["time", "budget", "time"] },
  Ambitious: { desc: "Wants to climb, with you or without you.", poach: 1.6, wants: ["backing", "budget", "money"] },
  Mercenary: { desc: "Goes where the money is.", poach: 1.4, wants: ["money", "money", "budget"] },
  Steady: { desc: "Does the job, doesn't make waves.", poach: 0.8, wants: ["time", "money", "budget"] },
  "Hot-headed": { desc: "Brilliant on a good day. Rows with people on a bad one.", poach: 1.1, wants: ["backing", "money", "backing"] },
};
export const WANTS = {
  none: { label: "No promises", desc: "Nothing promised." },
  money: { label: "A pay rise next season", desc: "10% more from next season." },
  budget: { label: "A decent budget", desc: "Their department's budget kept at Decent or better." },
  backing: { label: "Backing when asked", desc: "Never cut their department's budget." },
  time: { label: "Time to build", desc: "Not let go before the contract's up." },
};
/** Which budget each role spends (for 'budget' / 'backing' promises). */
export const ROLE_BUDGET = { groundsman: "pitch", mediaOfficer: "media", commercialManager: "commercial", welfareOfficer: "community", pa: "events", youthCoach: "youth", headCoach: "winBonus" };

const r1 = () => Math.random();
const halfRound = (v) => Math.max(0.5, Math.min(5, Math.round(v * 2) / 2));

export function enrichCandidate(c, rng = r1) {
  const stars = halfStars(c.rating);
  const subs = {};
  (SUBSTATS[c.role] || []).forEach(([k]) => (subs[k] = halfRound(stars + (rng() - 0.5) * 2)));
  const chars = Object.keys(CHARACTERS);
  const character = chars[Math.floor(rng() * chars.length)];
  const wants = CHARACTERS[character].wants[Math.floor(rng() * 3)];
  const width = 1 + Math.floor(rng() * 3) * 0.5; // 1 – 2 stars wide
  const lo = halfRound(Math.min(stars, Math.max(0.5, stars - rng() * width)));
  const range = (v) => {
    const l = halfRound(Math.max(0.5, v - rng() * width));
    return [l, halfRound(Math.min(5, Math.max(v, l + width)))];
  };
  const bg = BACKGROUNDS[c.role] || BACKGROUNDS.default;
  return {
    ...c,
    stars,
    shownRange: [lo, halfRound(Math.min(5, Math.max(stars, lo + width)))],
    sub: subs,
    subRanges: Object.fromEntries(Object.entries(subs).map(([k, v]) => [k, range(v)])),
    background: bg[Math.floor(rng() * bg.length)],
    flavour: FLAVOUR[Math.floor(rng() * FLAVOUR.length)],
    character,
    wants,
    idealContract: 1 + Math.floor(rng() * 3),
    leavesIn: 2 + Math.floor(rng() * 7),
    interviewed: false,
    morale: 65,
  };
}

/** What you can see of a candidate right now. */
export function candidateView(c) {
  const known = !!c.interviewed;
  return {
    stars: known ? [c.stars, c.stars] : c.shownRange || [halfStars(c.rating), halfStars(c.rating)],
    subs: (SUBSTATS[c.role] || []).map(([k, label, desc]) => ({ key: k, label, desc, range: known ? [c.sub?.[k], c.sub?.[k]] : c.subRanges?.[k] || [0, 5] })),
    character: known ? c.character : null,
    wants: known ? c.wants : null,
    idealContract: known ? c.idealContract : null,
    known,
  };
}

export const acceptLabel = (p) => (p < 0.3 ? "Unlikely" : p < 0.55 ? "Could go either way" : p < 0.8 ? "Likely" : "Very likely");

/**
 * Chance the candidate says yes to an offer.
 * offer = { wageMult: 0.85|1|1.2, contract: 1..3, promise: 'none'|'money'|'budget'|'backing'|'time' }
 */
export function acceptChance(state, c, offer) {
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const rep = team?.reputation ?? 60;
  const suited = 45 + (c.stars ?? halfStars(c.rating) ?? 2.5) * 9;
  const ideal = c.idealContract || 2;
  let p = 0.5 + (rep - suited) / 60;
  const merc = c.character === "Mercenary" ? 1.5 : 1;
  p += ((offer.wageMult ?? 1) - 1) * 1.5 * merc;
  if (offer.promise && offer.promise !== "none") p += offer.promise === c.wants ? 0.3 : 0.05;
  const cd = Math.abs((offer.contract ?? ideal) - ideal);
  p += cd === 0 ? 0.1 : -0.05 * cd;
  p -= (state.staffReputation || 0) * 0.08;
  return Number.isFinite(p) ? Math.max(0.05, Math.min(0.95, p)) : 0.5;
}

export const moodLabelStaff = (m) => (m >= 70 ? "Settled" : m >= 45 ? "Content" : "Unsettled");

/** Stars the member actually works at (unsettled staff drop a star). */
export const effStars = (m) => (m ? Math.max(0, staffStars(m.rating) - ((m.morale ?? 65) < 45 ? 1 : 0)) : 0);

/** A market with at least one candidate per role plus extras. */
export function generateMarket(state, count = 18) {
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const rep = team?.reputation ?? 60;
  const roles = Object.keys(STAFF_ROLES);
  const out = roles.map((r) => candidateFor(r, rep));
  while (out.length < count) out.push(candidateFor(roles[Math.floor(Math.random() * roles.length)], rep));
  return out;
}

// Renewals build on what they're paid now (wages already follow the league's money)
export const renewTerms = (m) => ({ wage: Math.round(((m.wage || staffWage(m.role, m.rating)) * 1.06) / 100) * 100, contract: 3, fee: Math.round((m.wage || staffWage(m.role, m.rating)) * 2) });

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
