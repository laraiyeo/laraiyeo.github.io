/**
 * staffSystem.js — staff skill levels, wages, contracts, courses and the
 * concrete gameplay effects of each role.
 *
 * state.staff keeps its legacy shape ({ [role]: { id, name, rating, wage,
 * contract } }) so existing consumers (training, match engine, injuries)
 * keep reading `rating`. Skill is shown as 1–5 stars derived from rating.
 *
 * Ratings are RELATIVE to the club's league (staffRelativity.js): each member
 * has an absolute `ability` and `rating` is what that ability is worth in the
 * current division, kept in step after every action. Effects read the
 * relative rating through staffMember / staffRating / effectiveStaffStars.
 */
import { STAFF_ROLES, staffStars, halfStars, getScoutAccuracy, getFacilityLevel } from "./clubSystems";
import { hash01 } from "./clubScale";
import { staffMember, staffRating, relativeMember, leagueContext, starGlyphs, starsInLeague } from "./staffRelativity";
import { budgetsForNewChair } from "./budgets";
import { eliteMult } from "./training";

export { staffStars, halfStars, getScoutAccuracy };
export { staffMember, staffRating, relativeMember, leagueContext, starGlyphs };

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

/**
 * In-depth view of someone already at the club (tap a member in the Club
 * Office or Staff screen): the same skills a hiring candidate shows, but as
 * the truth (they work for you), plus their deal, mood and time at the club.
 * Older saves' staff may lack sub-skills, character and the rest: each falls
 * back to something sensible (sub-skills to their overall stars).
 */
export function memberView(m0, role, state) {
  if (!m0) return null;
  const m = relativeMember(m0, state) || m0;
  const r = role || m.role;
  const stars = halfStars(m.rating);
  const morale = Number.isFinite(m.morale) ? m.morale : 65;
  const subs = (SUBSTATS[r] || []).map(([k, label, desc]) => {
    const v = Number.isFinite(m.sub?.[k]) ? m.sub[k] : stars;
    return { key: k, label, desc, value: v, range: [v, v] };
  });
  const season = state?.currentSeason || 1;
  const since = Number.isFinite(m.hiredSeason) ? m.hiredSeason : null;
  const ch = m.character && CHARACTERS[m.character] ? m.character : null;
  return {
    role: r,
    name: m.name || "Unnamed",
    rating: m.rating || 0,
    stars,
    effStars: effStars({ ...m, morale }),
    subs,
    character: ch,
    characterDesc: ch ? CHARACTERS[ch].desc : null,
    background: m.background || null,
    flavour: m.flavour || null,
    age: Number.isFinite(m.age) ? m.age : null,
    wage: m.wage || 0,
    contract: m.contract || 0,
    idealContract: m.idealContract || null,
    morale,
    mood: moodLabelStaff(morale),
    unsettled: morale < 45,
    seasons: since != null ? Math.max(0, season - since) : null,
    inherited: !!m.inherited,
    promise: m.promise?.type && WANTS[m.promise.type] ? { ...m.promise, label: WANTS[m.promise.type].label, desc: WANTS[m.promise.type].desc } : null,
    wants: m.wants && WANTS[m.wants] ? WANTS[m.wants].label : null,
    courses: m.lastCourse ? 1 : 0,
    // Stars are relative to the league: "★★★ in Championship (★★★★★ in League One)"
    league: leagueLine(m, state),
  };
}

/** The detail view's league line, or null without a state. */
function leagueLine(m, state) {
  let ctx = null;
  try {
    ctx = state ? leagueContext(m, state) : null;
  } catch (e) {
    ctx = null;
  }
  if (!ctx) return null;
  const here = `${starGlyphs(ctx.here.stars)} in ${ctx.here.name}`;
  const other = ctx.other && ctx.other.stars !== ctx.here.stars ? `${starGlyphs(ctx.other.stars)} in ${ctx.other.name}` : ctx.other ? `the same in ${ctx.other.name}` : null;
  return { ...ctx, text: other ? `${here} (${other})` : here };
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

/** Stars the member actually works at (unsettled staff drop a star). Pass
 *  `state` to see them from the current league (effectiveStaffStars). */
export const effStars = (m, state) => {
  const x = state ? relativeMember(m, state) : m;
  return x ? Math.max(0, staffStars(x.rating) - ((x.morale ?? 65) < 45 ? 1 : 0)) : 0;
};
/** Whole stars (0–5) the holder of `role` works at in the current league. */
export const effectiveStaffStars = (member, state) => effStars(member, state);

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

// ─────────────────────────────────────────────────────────────────────────────
// Contract renewals at a chosen pay rise (Staff screen, Club Office and the
// "contracts ended" mail all use these). The manager picks a rise of 5%, 7.5%
// or 10% and a length; the member may turn a low offer down depending on how
// good they are, how happy they are and their character. Answers are fixed per
// member, season and offer, so asking again with the same terms changes
// nothing, and a refused rise rules out anything lower that season.
// ─────────────────────────────────────────────────────────────────────────────

export const RENEW_RAISES = [0.05, 0.075, 0.1];
export const RENEW_YEARS = [1, 2, 3];
export const raiseLabel = (r) => `+${Math.round((r || 0) * 1000) / 10}%`;

/** Wage, length and signing fee for a renewal at `raise` (0.05 – 0.10) for `years`. */
export function renewOffer(m, raise = RENEW_RAISES[0], years = 3) {
  const now = m?.wage || staffWage(m?.role, m?.rating || 60);
  const r = Math.max(0, Math.min(0.25, Number(raise) || 0));
  const y = Math.max(1, Math.min(3, Math.round(Number(years) || 1)));
  return {
    raise: r,
    contract: y,
    current: now,
    wage: Math.round((now * (1 + r)) / 100) * 100,
    // Signing fee: a week's wages for a one-year deal up to two for three years
    fee: Math.round(now * (0.5 + 0.5 * y)),
  };
}

/**
 * Chance (0.05 – 0.97) the member signs. Better staff expect more, settled staff
 * sign more readily, Loyal ones nearly always, Mercenaries want the big number.
 * `expired`: the contract has already run out (they're a little harder to keep).
 */
export function renewChance(state, m, raise = RENEW_RAISES[0], years = 3, { expired = false } = {}) {
  if (!m) return 0;
  const stars = halfStars(m.rating) || 2.5;
  const merc = m.character === "Mercenary" ? 1.6 : 1;
  let p = 0.6 + (raise - 0.05) * 7 * merc;
  p += ((m.morale ?? 65) - 60) / 90;
  p -= Math.max(0, stars - 2.5) * 0.07;
  p += { Loyal: 0.15, Steady: 0.05, Ambitious: -0.06, Mercenary: -0.08, "Hot-headed": -0.03 }[m.character] || 0;
  if (m.promise?.broken) p -= 0.25;
  if (m.idealContract) p -= 0.04 * Math.abs(years - m.idealContract);
  const team = state?.teams?.find((t) => t.id === state.playerTeam);
  if (team?.reputation != null) p += (team.reputation - (45 + stars * 9)) / 160;
  if (expired) p -= 0.05;
  return Number.isFinite(p) ? Math.max(0.05, Math.min(0.97, p)) : 0.5;
}

/** Why this rise can't be offered right now (they already turned down as much), or null. */
export function renewBlock(state, m, raise) {
  const t = m?.renewTalks;
  if (!t || t.season !== state?.currentSeason) return null;
  if (t.refusedAt != null && raise <= t.refusedAt + 1e-9) return `Turned down ${raiseLabel(t.refusedAt)}`;
  return null;
}

/**
 * The member's answer to an offer: { ok, chance, offer, member } where `member`
 * is the updated member (new wage/contract when ok, the refusal noted when not).
 */
export function renewAnswer(state, m, raise, years, opts = {}) {
  const offer = renewOffer(m, raise, years);
  const chance = renewChance(state, m, offer.raise, offer.contract, opts);
  const roll = hash01(`renew_${m?.id || m?.name}_${state?.currentSeason || 1}_${Math.round(offer.raise * 1000)}_${offer.contract}`);
  const ok = !renewBlock(state, m, offer.raise) && roll < chance;
  const member = ok
    ? { ...m, wage: offer.wage, contract: offer.contract, morale: Math.min(100, (m.morale ?? 65) + 4), renewTalks: undefined }
    : { ...m, renewTalks: { season: state?.currentSeason || 1, refusedAt: Math.max(offer.raise, m?.renewTalks?.season === state?.currentSeason ? m.renewTalks.refusedAt ?? 0 : 0) } };
  return { ok, chance, offer, member };
}

/** Strength bonus for the live engine from the coaching staff. */
export function getMatchPrepBoost(state) {
  const r = (k) => staffRating(state, k);
  return r("headCoach") * 0.03 + r("assistantManager") * 0.015 + r("analyst") * 0.012;
}

/** Human-readable list of what the current staff is doing for the club. */
export function staffEffects(state) {
  const st = (k) => staffStars(staffRating(state, k));
  return [
    { key: "training", label: "Training gains", value: `+${Math.round((staffRating(state, "headCoach") / 220) * 100 + (st("attackCoach") + st("defenceCoach") + st("goalkeepingCoach")) * 4)}%`, icon: "barbell" },
    { key: "injury", label: "Injury recovery", value: `${st("physio") * 8}% faster`, icon: "medkit" },
    { key: "scout", label: "Scout's read (OVR)", value: `±${Math.ceil(require("./scouting").baseRatingWidth(state) / 2)}`, icon: "search" },
    { key: "youth", label: "Youth intake", value: `+${st("youthCoach")} potential`, icon: "school" },
    { key: "prep", label: "Match preparation", value: `+${getMatchPrepBoost(state).toFixed(1)}`, icon: "analytics" },
    { key: "sponsor", label: "Sponsor offers", value: `+${st("commercialManager") * 6}%`, icon: "megaphone" },
    { key: "pitch", label: "Pitch condition", value: st("groundsman") >= 4 ? "Immaculate" : st("groundsman") >= 2 ? "Good" : "Patchy", icon: "leaf" },
    { key: "matchday", label: "Matchday revenue", value: `+${st("stadiumManager") * 4}%`, icon: "ticket" },
  ];
}

const ageFactor = (age) => (age <= 21 ? 1.3 : age <= 24 ? 1 : age <= 28 ? 0.35 : age <= 31 ? 0.15 : 0.05);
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
  const physio = staffStars(staffRating(state, "physio"));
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
      const s = staffStars(staffRating(state, role));
      if (s) {
        chance += s * 0.014;
        attrs = u.attrs;
      }
    });
    chance *= ageFactor(p.age || 25) * eliteMult(p.overall);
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

/** Key of a member inside a "contracts ended" mail (old staff may have no id). */
export const expiredKey = (m) => String(m?.id ?? m?.name ?? "");

/**
 * STAFF_EXPIRED_DECISION { mailId, staffId, decision: "release" | "renew", raise, years }
 * — the manager's answer, from the mail, for one member whose contract ran out.
 * "release" just lets them go (the contract is over: nothing to pay). "renew"
 * offers a new deal at a pay rise; if they sign they're back in their chair (if
 * it is still empty) and the signing fee is paid. A refusal rules out anything
 * up to that rise; a refusal at the top rise means they're gone.
 * The decision is kept in the mail's payload (`data.decisions[key]`).
 */
export function expiredStaffDecision(s, p = {}, pay) {
  const mail = (s.mailbox || []).find((x) => x.id === p.mailId);
  const d = mail?.data;
  if (!d || d.kind !== "staffExpired") return s;
  const key = String(p.staffId ?? "");
  const m = (d.staff || []).find((x) => expiredKey(x) === key);
  if (!m || d.decisions?.[key]) return s;
  const patch = (st, member, decision) => ({
    ...st,
    mailbox: (st.mailbox || []).map((x) =>
      x.id !== mail.id
        ? x
        : {
            ...x,
            read: true,
            data: {
              ...x.data,
              staff: (x.data.staff || []).map((y) => (expiredKey(y) === key ? member : y)),
              decisions: decision ? { ...(x.data.decisions || {}), [key]: decision } : x.data.decisions || {},
            },
          },
    ),
  });
  if (p.decision === "release") return patch(s, m, { status: "released", season: s.currentSeason, week: s.currentWeek });
  if (p.decision !== "renew") return s;
  const role = m.role;
  if (!role || !STAFF_ROLES[role] || s.staff?.[role]) return s; // the chair has been filled since
  const r = renewAnswer(s, m, p.raise ?? RENEW_RAISES[0], p.years ?? 2, { expired: true });
  if (!r.ok) {
    const last = r.offer.raise >= RENEW_RAISES[RENEW_RAISES.length - 1] - 1e-9;
    return patch(s, r.member, last ? { status: "refused", raise: r.offer.raise, season: s.currentSeason, week: s.currentWeek } : null);
  }
  const team = s.teams?.find((t) => t.id === s.playerTeam);
  if ((team?.budget || 0) < r.offer.fee) return s;
  const back = { ...r.member, role, hiredSeason: m.hiredSeason ?? s.currentSeason, hiredWeek: m.hiredWeek ?? s.currentWeek };
  // The chair was empty since the contract ended: the department restarts from the minimum
  const base = budgetsForNewChair(s, role);
  let next = { ...base, staff: { ...(base.staff || {}), [role]: back } };
  next = patch(next, r.member, { status: "renewed", raise: r.offer.raise, years: r.offer.contract, wage: r.offer.wage, season: s.currentSeason, week: s.currentWeek });
  return typeof pay === "function" ? pay(next, -r.offer.fee, "staff", `${m.name} re-signed for ${r.offer.contract} year${r.offer.contract > 1 ? "s" : ""} (${raiseLabel(r.offer.raise)} pay)`) : next;
}

/** Members of a "contracts ended" mail still waiting for an answer. */
export function expiredUndecided(mail) {
  const d = mail?.data;
  if (d?.kind !== "staffExpired") return [];
  return (d.staff || []).filter((m) => !d.decisions?.[expiredKey(m)]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Who comes calling for a member of staff
// ─────────────────────────────────────────────────────────────────────────────

/** How often the approach is from a club in your own league, when clubs abroad want them too. */
export const POACH_LEAGUE_SHARE = 0.4;
/** A club in another league only asks for someone who'd still be this good there (stars). */
export const POACH_MIN_STARS_THERE = 2.5;

/**
 * The club that approaches a member of staff (clubReducer staffWeek): a
 * league rival of similar standing, or a club from another league or
 * country (state.world) — one at your level or above, in a division where the
 * member would still be at least POACH_MIN_STARS_THERE stars (staffRelativity:
 * a League One 5★ is a ½★ in the Premier League, so the Premier League doesn't
 * ask). A bigger club offers more: 35% over their wage, up to 70%.
 * `roll(tag)` → [0, 1) (seeded by the caller).
 * Returns { club, clubId, wageMult, from } — `from` = { key, league, country,
 * flag, abroad, stars } for a club outside the league, else null.
 */
export function poachSuitor(state, m, { rep = 60, roll = Math.random } = {}) {
  const mine = state?.playerTeam;
  const rivals = (state?.teams || []).filter((t) => !t.guest && t.id !== mine && (t.reputation || 60) >= rep - 6);
  const world = state?.world;
  const ourKey = world?.userLeague;
  const ourCountry = world?.meta?.[ourKey]?.country || null;
  const myTeam = (state?.teams || []).find((t) => t.id === mine);
  const top = [...(myTeam?.players || [])].map((p) => p.overall || 60).sort((a, b) => b - a).slice(0, 16);
  const ourRating = Number(world?.teams?.[String(mine)]?.rating) || (top.length ? top.reduce((a, v) => a + v, 0) / top.length : 65);
  const abroad = [];
  if (m && world?.leagues) {
    for (const [key, lg] of Object.entries(world.leagues)) {
      if (key === ourKey) continue;
      const stars = starsInLeague(m, state, key);
      if (stars == null || stars < POACH_MIN_STARS_THERE) continue;
      const meta = world.meta?.[key] || {};
      for (const id of lg.teams || []) {
        const w = world.teams?.[String(id)];
        if (!w || String(id) === String(mine) || (w.rating || 60) < ourRating - 3) continue;
        abroad.push({ id: String(id), w, key, meta, stars });
      }
    }
  }
  const pick = (list, tag) => list[Math.min(list.length - 1, Math.floor(roll(tag) * list.length))];
  if (rivals.length && (!abroad.length || roll("where") < POACH_LEAGUE_SHARE)) {
    const t = pick(rivals, "club");
    return { club: t.name || t.displayName || "A rival club", clubId: t.id, wageMult: 1.35, from: null };
  }
  if (abroad.length) {
    const x = pick(abroad, "club");
    const step = Math.max(0, Math.min(0.35, ((x.w.rating || 60) - ourRating) * 0.025));
    return {
      club: x.w.name || "A club abroad",
      clubId: x.id,
      wageMult: Math.round((1.35 + step) * 100) / 100,
      from: { key: x.key, league: x.meta.name || x.key, country: x.meta.country || "", flag: x.meta.flag || "", abroad: !!(x.meta.country && ourCountry && x.meta.country !== ourCountry), stars: x.stars },
    };
  }
  return { club: "A rival club", clubId: null, wageMult: 1.35, from: null };
}
