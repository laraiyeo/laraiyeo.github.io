/**
 * fans.js — fan base, fan segments with moods, and matchday attendance.
 *
 * Each home match the crowd is built up per segment (ultras, core fans,
 * families, casuals, corporate) from a set of named reasons — form, table
 * position, opponent, ticket price, comfort, facilities, weather, star
 * players, promotions and the fans' mood — so the Fans screen can show
 * exactly why people came (or didn't). Moods move every week with results,
 * prices, transfers and what is built on the ground, and feed back into
 * attendance, sponsor value and state.dynamics.fanMood.
 */
import { autoTicketPrice, autoConcessionPrice, defaultTicketing } from "./ticketing";
import { getStadiumRevenueMultiplier, getSeatTier, getPitchOption, staffStars } from "./clubSystems";
import { groundEffects, stadiumMood, roofCoverage, fanBaseFor, fanLevelMult, NEW_CLUB_FAN_SHARE, execBoxCount, FAN_SEGMENT_KEYS } from "./groundBuilder";
import { leagueLevel } from "./clubScale";
import { followerEffects, initialFollowers } from "./media";
import { budgetIndex, COMMUNITY_MOOD } from "./budgets";
import { pitchHomeEdge } from "./pitch";
import { sponsorFanEffects } from "./sponsors";
import { staffRating } from "./staffRelativity";
import { teamById } from "./teamLookup";
import { matchConditions, conditionsFor, crowdWeather } from "./matchConditions";
import { isNeutral, stationAtHome } from "./venues";

export const SEGMENTS = {
  ultras: { name: "Ultras", icon: "flame", color: "#FF5C7A", share: 0.06, rate: 0.95, loyal: 0.8, price: 0.5, result: 1.4, comfort: 0.2, star: 0.4, transfer: 1.2, atmosphere: 1.5, desc: "Drums, flags, every away day. Want a loud end and a winning side." },
  core: { name: "Core Fans", icon: "people", color: "#00E08A", share: 0.34, rate: 0.82, loyal: 0.72, price: 0.8, result: 1.0, comfort: 0.5, star: 0.6, transfer: 1.0, atmosphere: 0.8, desc: "Season-ticket holders. Loyal, but they notice prices and sales." },
  families: { name: "Families", icon: "happy", color: "#FFC94A", share: 0.22, rate: 0.45, loyal: 0.4, price: 1.6, result: 0.6, comfort: 1.4, star: 0.8, transfer: 0.4, atmosphere: 0.3, desc: "Price-sensitive. Want a roof, food, toilets and somewhere to park." },
  casuals: { name: "Casuals", icon: "walk", color: "#4DA3FF", share: 0.3, rate: 0.22, loyal: 0.25, price: 1.3, result: 1.3, comfort: 0.8, star: 1.4, transfer: 0.6, atmosphere: 0.5, desc: "Come when the team is flying or a big name is in town." },
  corporate: { name: "Corporate", icon: "briefcase", color: "#A78BFA", share: 0.08, rate: 0.35, loyal: 0.55, price: 0.2, result: 0.7, comfort: 1.5, star: 0.6, transfer: 0.3, atmosphere: 0.1, desc: "Boxes and lounges. Care about comfort and the league position." },
};

export const PROMOTIONS = {
  none: { name: "No promotion", desc: "Standard matchday", seg: {}, revenue: 1 },
  kids: { name: "Kids for a quid", desc: "Families +25%, ticket yield −8%", seg: { families: 0.25 }, revenue: 0.92, mood: { families: 2 } },
  twoForOne: { name: "Two for one", desc: "Casuals +30%, ticket yield −15%", seg: { casuals: 0.3 }, revenue: 0.85, mood: { casuals: 1.5 } },
  loyalty: { name: "Loyalty day", desc: "Core & ultras +10%, yield −5%, mood up", seg: { core: 0.1, ultras: 0.1 }, revenue: 0.95, mood: { core: 2, ultras: 2 } },
  student: { name: "Student night", desc: "Casuals +15%, yield −5%", seg: { casuals: 0.15 }, revenue: 0.95, mood: { casuals: 1 } },
};

export const WEATHER = {
  sunny: { name: "Sunny", icon: "sunny", f: 0.03 },
  cloudy: { name: "Cloudy", icon: "cloudy", f: 0 },
  rain: { name: "Rain", icon: "rainy", f: -0.08 },
  wind: { name: "Windy", icon: "flag", f: -0.03 },
  cold: { name: "Freezing", icon: "snow", f: -0.12 },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const hash = (s) => {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
};

export const moodLabel = (m) =>
  m >= 80 ? { label: "Ecstatic", color: "#22C55E" } :
  m >= 65 ? { label: "Happy", color: "#7BD88F" } :
  m >= 50 ? { label: "Content", color: "#4DA3FF" } :
  m >= 35 ? { label: "Restless", color: "#FFC94A" } :
  m >= 20 ? { label: "Angry", color: "#FFA53D" } : { label: "Furious", color: "#F0526B" };

/**
 * A club's supporters at the start of a career. The fan base follows the
 * division as well as the reputation (groundBuilder.fanBaseFor), and a club
 * the manager has just created starts with about half the following of an
 * established club at that level — it grows with results.
 */
export function createFans(team, { level = 1, newClub = false } = {}) {
  const segments = {};
  FAN_SEGMENT_KEYS.forEach((k) => (segments[k] = { mood: 58 }));
  const full = fanBaseFor(team?.reputation ?? 60, level);
  const base = Math.round(newClub ? full * NEW_CLUB_FAN_SHARE : full);
  return { v: 2, base, followers: initialFollowers({ base }), segments, attendance: [], moodHistory: [], drivers: [], seenTransfers: [], seasons: [], ...(newClub ? { newClub: true } : {}) };
}

/**
 * Old saves (fans v1) sized every club's following as if it played in the top
 * flight, so lower-league grounds sold out every week. Bring the fan base and
 * the online following down to the club's division once.
 */
export function migrateFans(fans, level = 1) {
  if (!fans || (fans.v || 1) >= 2) return fans;
  const k = fanLevelMult(level);
  return {
    ...fans,
    v: 2,
    base: Math.round((fans.base || 0) * k),
    ...(fans.followers != null ? { followers: Math.max(500, Math.round(fans.followers * k)) } : {}),
  };
}

export function overallMood(fans) {
  let w = 0;
  let m = 0;
  FAN_SEGMENT_KEYS.forEach((k) => {
    const d = SEGMENTS[k];
    w += d.share * d.rate;
    m += d.share * d.rate * (fans?.segments?.[k]?.mood ?? 55);
  });
  return w ? m / w : 55;
}

const moodMult = (mood) => 0.6 + (mood / 100) * 0.8;

/** Last 5 results for the club, -1..1 */
export function clubForm(state, teamId = state.playerTeam, skipId = null) {
  const ms = (state.matches || [])
    .filter((m) => m.played && !m.isFriendly && m.id !== skipId && (m.homeTeam === teamId || m.awayTeam === teamId))
    .sort((a, b) => b.week - a.week)
    .slice(0, 5);
  if (!ms.length) return 0;
  const pts = ms.reduce((s, m) => {
    const f = m.homeTeam === teamId ? m.homeScore : m.awayScore;
    const a = m.homeTeam === teamId ? m.awayScore : m.homeScore;
    return s + (f > a ? 1 : f === a ? 0 : -1);
  }, 0);
  return pts / ms.length;
}

const COMMON = new Set(["club", "real", "united", "city", "athletic", "atletico", "sporting", "football", "town", "rovers", "wanderers", "albion", "hotspur", "county", "olympique", "racing", "dynamo", "inter", "borussia", "deportivo", "fc", "afc", "sc", "cf", "de", "la", "le"]);
export function isDerby(a, b) {
  if (!a || !b) return false;
  const words = (n) => (n || "").toLowerCase().split(/[\s.-]+/).filter((w) => w.length >= 4 && !COMMON.has(w));
  const wa = new Set(words(a.name));
  return words(b.name).some((w) => wa.has(w));
}

const leagueWealth = (teams) => {
  const w = (t) => (t?.players || []).reduce((s, p) => s + (p.wage || 0), 0);
  return teams?.length ? teams.reduce((s, t) => s + w(t), 0) / teams.length : 500000;
};

const capacityOf = (stadium) => Object.values(stadium?.stands || {}).reduce((s, x) => s + (x?.seats || 0), 0);

/** The weather a crowd turns out in (a key of WEATHER): that of the match on the pitch. */
export const weatherFor = (state, match) => crowdWeather(matchConditions(state, match, teamById(state, match?.homeTeam)));
/** The weather at the manager's ground in a week without a match (an outdoor event: a Saturday afternoon). */
export const groundWeather = (state, key, week) => crowdWeather(conditionsFor({ id: key, week, day: 0, kickoff: 900, season: state?.currentSeason || 1 }, { station: stationAtHome(state) }));

/**
 * Everything about a home match that doesn't depend on the ticket price —
 * computed once so the ticketing panel can sweep prices cheaply.
 */
/** "Champions League" / "Europa League" / "Conference League" (or null). */
const euroTier = (m) => {
  if (!m?.isEuro && !/champions|europa|conference/i.test(m?.competition || "")) return null;
  const c = `${m.euroKey || ""} ${m.competition || ""}`;
  return /conference|uecl/i.test(c) ? "uecl" : /europa|uel/i.test(c) ? "uel" : "ucl";
};
/** Knock-out stage of a round name: 0 none/early … 4 final. */
const roundStage = (round = "") => {
  const r = String(round || "");
  if (/semi/i.test(r)) return 3;
  if (/quarter/i.test(r)) return 2;
  if (/final/i.test(r)) return 4;
  if (/round of 16|last 16|eighth/i.test(r)) return 1;
  return 0;
};
/**
 * What kind of occasion a home match is: European nights pull far more than
 * a league game, an early domestic cup round (often midweek, often against a
 * lesser side) far less, and the later rounds build to a sell-out.
 */
export function occasionFactor(match) {
  if (!match?.isCup) return { f: 0, label: "League match" };
  const stage = roundStage(match.round);
  const euro = euroTier(match);
  const comp = match.competition || "Cup";
  if (euro) {
    const base = { ucl: 0.3, uel: 0.17, uecl: 0.08 }[euro];
    const ko = /play-?off/i.test(match.round || "") ? 0.03 : [0, 0.08, 0.14, 0.22, 0.32][stage];
    return { f: base + ko, label: `European night: ${comp}` };
  }
  const f = [/^first round$|round of (64|128)|preliminary|qualif/i.test(match.round || "") ? -0.2 : /round of 32/i.test(match.round || "") ? -0.12 : -0.06, -0.02, 0.07, 0.2, 0.38][stage];
  return { f, label: stage >= 2 ? `${comp} ${match.round}` : `${comp}: ${match.round || "early round"} (midweek)` };
}

const tableOrder = (league) =>
  [...(league || [])].sort((a, b) => (b.points || 0) - (a.points || 0) || (b.goalDifference ?? (b.goalsFor || 0) - (b.goalsAgainst || 0)) - (a.goalDifference ?? (a.goalsFor || 0) - (a.goalsAgainst || 0)) || (b.goalsFor || 0) - (a.goalsFor || 0));

/**
 * What a league game is worth late in the season: a title or promotion race
 * and a relegation fight bring people in; a mid-table side with nothing left
 * to play for loses its casual fans.
 */
export function stakesFactor(state, match) {
  if (match?.isCup || match?.isFriendly) return null;
  const table = tableOrder(state.league);
  const n = table.length;
  if (n < 6) return null;
  const i = table.findIndex((e) => e.teamId === state.playerTeam);
  if (i < 0) return null;
  const me = table[i];
  const games = 2 * (n - 1);
  const frac = (me.played || 0) / games;
  if (frac < 0.55) return null;
  const late = Math.min(1, (frac - 0.55) / 0.35);
  const left = Math.max(1, games - (me.played || 0));
  const reach = left * 3;
  const top = table[0].points || 0;
  const safe = table[Math.max(0, n - 4)]?.points || 0;
  if (i < 3 || top - (me.points || 0) <= Math.min(9, reach * 0.4)) return { f: 0.05 + 0.08 * late, label: i === 0 ? "Top of the table run-in" : "In the race at the top" };
  if (i >= n - 3 || (me.points || 0) - safe <= 4) return { f: 0.03 + 0.04 * late, label: "Relegation fight" };
  if (frac >= 0.72 && top - (me.points || 0) > reach * 0.6 && (me.points || 0) - safe > Math.min(reach, 12)) return { f: -0.04 - 0.08 * late, label: "Nothing left to play for" };
  return null;
}

export function attendanceContext(state, match) {
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const oppId = match ? (match.homeTeam === state.playerTeam ? match.awayTeam : match.homeTeam) : null;
  const opp = state.teams.find((t) => t.id === oppId) || null;
  const rep = team?.reputation ?? 60;
  const fans = state.fans || createFans(team, { level: leagueLevel(state) });
  const n = state.league?.length || state.teams.length || 20;
  const played = state.league?.find((e) => e.teamId === state.playerTeam)?.played || 0;
  const table = tableOrder(state.league);
  const pos = table.findIndex((e) => e.teamId === state.playerTeam) + 1 || Math.ceil(n / 2);
  const oppPos = opp ? table.findIndex((e) => e.teamId === opp.id) + 1 : 0;
  const ge = groundEffects(state.ground);
  const sm = stadiumMood(state.stadium);
  const cover = roofCoverage(state.stadium);
  const comfort = getSeatTier(state.stadium?.seatTier).comfort;
  const week = match?.week || state.currentWeek;
  const weatherKey = match ? weatherFor(state, { ...match, week }) : "cloudy";
  const weather = WEATHER[weatherKey];
  const form = clubForm(state, state.playerTeam, match?.id);

  const avgOvr = (t) => {
    const top = [...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
    return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  };
  const leagueAvg = state.teams.reduce((s, t) => s + avgOvr(t), 0) / Math.max(1, state.teams.length);
  const stars = (team?.players || []).filter((p) => p.overall >= leagueAvg + 7 && !p.loanedOut).length;
  const leagueTeams = state.league?.length ? state.teams.filter((t) => !t.guest && state.league.some((e) => e.teamId === t.id)) : state.teams.filter((t) => !t.guest);
  const topReps = [...leagueTeams].sort((a, b) => (b.reputation || 0) - (a.reputation || 0)).slice(0, 3).map((t) => t.id);
  const avgRep = leagueTeams.reduce((s, t) => s + (t.reputation || 60), 0) / Math.max(1, leagueTeams.length);
  const oppRep = opp?.reputation || 60;
  // A visiting side draws on two counts: how big it is next to us, and how big a name it is in this league
  const oppPull = opp
    ? clamp((oppRep - rep) * 0.005, -0.1, 0.2) + clamp((oppRep - avgRep) * 0.009, -0.05, 0.3) + (topReps.includes(opp.id) && !opp.guest ? 0.04 : 0) + (played > 5 && oppPos > 0 && oppPos <= 3 && !match?.isCup ? 0.04 : 0)
    : 0;
  const occasion = occasionFactor(match);
  // An early cup round is only a turn-off against ordinary opposition: draw a giant and it's the day of the season
  if (occasion.f < 0) occasion.f *= clamp(1 - Math.max(0, oppPull - 0.08) * 4, 0, 1);
  // Glamour ties and big nights bring people who aren't regulars (0..1)
  const glamour = clamp(Math.max(0, oppPull - 0.1) * 2 + Math.max(0, occasion.f - 0.15), 0, 1);
  const stakes = stakesFactor(state, match);
  // Every gate is a little different: kick-off time, TV pick, traffic…
  const onTheDay = match?.id != null ? (hash(`${match.id}_gate`) - 0.5) * 0.12 : 0;
  const nowAbs = state.currentSeason * 60 + state.currentWeek;
  const recentSignings = (state.transferHistory || []).filter(
    (t) => t.type === "IN" && t.season === state.currentSeason && nowAbs - (t.season * 60 + (t.week || 0)) <= 4 && (t.overall || 0) >= avgOvr(team) + 2,
  ).length;
  const stadiumStars = staffStars(staffRating(state, "stadiumManager"));

  // Named factors as fractions of normal demand; per-segment weights pick who cares
  const factors = [
    { key: "form", label: form >= 0 ? "Team in form" : "Poor run of form", icon: "trending-up", f: form * 0.15, w: "result" },
    { key: "table", label: "League position", icon: "podium", f: played > 2 ? (0.5 - (pos - 1) / Math.max(1, n - 1)) * 0.2 : 0, w: "result" },
    { key: "opponent", label: opp ? `Opponent: ${opp.name}` : "Opponent", icon: "shield", f: clamp(oppPull, -0.14, 0.45), w: "star", base: 0.5 },
    { key: "derby", label: "Local derby", icon: "flame", f: opp && isDerby(team, opp) ? 0.18 : 0, w: "atmosphere", base: 0.6 },
    { key: "cup", label: occasion.label, icon: euroTier(match) ? "star" : "trophy", f: occasion.f, w: "star", base: 0.7 },
    { key: "stakes", label: stakes?.label || "What's at stake", icon: "flag", f: stakes?.f || 0, w: "result", base: 0.5 },
    { key: "day", label: "On the day", icon: "time", f: onTheDay, w: "result", base: 1 },
    { key: "stars", label: `Star players (${stars})`, icon: "star", f: Math.min(0.12, stars * 0.025) + recentSignings * 0.03, w: "star" },
    { key: "comfort", label: "Stadium comfort (seats, roof)", icon: "umbrella", f: (comfort - 1) * 0.025 + cover * 0.05 - 0.02, w: "comfort" },
    { key: "facilities", label: "Bars, food & facilities", icon: "beer", f: ge.attendance.access + ge.attendance.fanZone + Math.min(0.06, (ge.servingCapacity - 6000) / 300000) + stadiumStars * 0.004, w: "comfort" },
    { key: "weather", label: `Weather: ${weather.name}`, icon: weather.icon, f: weather.f * (1 - cover * 0.85), w: "comfort" },
    { key: "followers", label: "Online following", icon: "phone-portrait", f: followerEffects(fans).crowdF, w: "star" },
    { key: "heritage", label: "Statues & gates", icon: "ribbon", f: ge.heritage || 0, w: "atmosphere", base: 0.6 },
  ];
  const promoKey = state.ticketing?.promo || "none";
  return {
    team, opp, rep, fans, factors, ge, sm, cover, weatherKey, promoKey,
    capacity: capacityOf(state.stadium),
    glamour,
    // Away following: a long European trip brings fewer than a league visit
    awayDraw: opp ? (euroTier(match) ? 400 + oppRep * 25 : 600 + oppRep * 30) : 0,
    wealth: leagueWealth(state.teams),
    revenueMult: getStadiumRevenueMultiplier(state.stadium),
    stadiumStars,
    execBoxes: execBoxCount(state.stadium),
    pitch: getPitchOption(state.stadium?.pitch).quality,
    sideServing: (state.sideIncome || []).reduce((a, x) => a + (x.serving || 0), 0),
    secretaryStars: staffStars(staffRating(state, "secretary")),
    toiletCapacity: ge.toiletCapacity,
  };
}

/**
 * Crowd + revenue for a home match. Shape is a superset of
 * ticketing.matchdayProjection so the ticketing panel can use it directly.
 */
export function attendanceFromContext(ctx, ticketing) {
  const t = ticketing || defaultTicketing();
  const autoPrice = autoTicketPrice(ctx.wealth, ctx.rep);
  const price = t.mode === "manual" && t.price > 0 ? t.price : autoPrice;
  const autoConc = autoConcessionPrice(ctx.wealth);
  const conc = t.concessionMode === "manual" && t.concessionPrice > 0 ? t.concessionPrice : autoConc;
  const promo = PROMOTIONS[t.promo || ctx.promoKey] || PROMOTIONS.none;

  const reasons = {};
  const addReason = (key, label, icon, v) => {
    if (!reasons[key]) reasons[key] = { key, label, icon, value: 0 };
    reasons[key].value += v;
  };
  const segments = {};
  let demand = 0;
  FAN_SEGMENT_KEYS.forEach((k) => {
    const d = SEGMENTS[k];
    const mood = ctx.fans.segments?.[k]?.mood ?? 55;
    const B = ctx.fans.base * d.share * d.rate;
    let mult = moodMult(mood);
    // Price bites multiplicatively, harder on price-sensitive groups, so takings peak and then fall
    const priceMul = Math.pow(autoPrice / price, 1.25 * (0.35 + d.price));
    addReason("regulars", "Regular support", "people", B);
    addReason("mood", "Fan mood", "heart", B * (moodMult(mood) - 1));

    ctx.factors.forEach((f) => {
      if (!f.f) return;
      const w = f.base != null ? Math.max(f.base, d[f.w] || 0) : d[f.w] || 0;
      mult += f.f * w;
      addReason(f.key, f.label, f.icon, B * f.f * w);
    });
    const atm = ((ctx.sm[k] || 0) + (ctx.ge.mood[k] || 0)) * 0.004;
    mult += atm;
    addReason("ground", "Ground attractions", "construct", B * atm);
    const pf = promo.seg?.[k] || 0;
    if (pf) {
      mult += pf;
      addReason("promo", `Promotion: ${promo.name}`, "megaphone", B * pf);
    }
    // Season tickets are paid for: the loyal part of each group turns up however bad it gets
    const floor = d.loyal || 0.04;
    if (mult < floor) {
      addReason("loyal", "Season-ticket holders", "card", B * (floor - mult));
      mult = floor;
    }
    const base = B * mult;
    const v = base * priceMul;
    addReason("price", price > autoPrice ? "Ticket price (above going rate)" : price < autoPrice ? "Ticket price (bargain)" : "Ticket price", "pricetag", v - base);
    segments[k] = v;
    demand += v;
  });

  // Neutrals for a big occasion: they buy like casuals
  if (ctx.glamour > 0) {
    const pm = Math.pow(autoPrice / price, 1.25 * (0.35 + SEGMENTS.casuals.price));
    const neutrals = ctx.glamour * (ctx.fans.base * 0.25 + ctx.capacity * 0.35) * pm;
    addReason("neutrals", "Big-match crowd (not regulars)", "sparkles", neutrals);
    segments.casuals = (segments.casuals || 0) + neutrals;
    demand += neutrals;
  }

  const awayFans = ctx.opp ? Math.round(Math.min(ctx.capacity * 0.06, ctx.awayDraw ?? 600 + (ctx.opp.reputation || 60) * 30)) : 0;
  const homeCap = Math.max(0, ctx.capacity - awayFans);
  const homeAttendance = Math.round(Math.min(demand, homeCap));
  const turnedAway = Math.max(0, Math.round(demand - homeCap));
  const scale = demand > 0 ? homeAttendance / demand : 0;
  Object.keys(segments).forEach((k) => (segments[k] = Math.round(segments[k] * scale)));
  const attendance = homeAttendance + awayFans;
  const reasonList = Object.values(reasons)
    .map((r) => ({ ...r, value: Math.round(r.value) }))
    .filter((r) => r.key === "regulars" || Math.abs(r.value) >= 25);
  if (awayFans) reasonList.push({ key: "away", label: "Away supporters", icon: "bus", value: awayFans });
  if (turnedAway > 0) reasonList.push({ key: "soldout", label: "Sold out — turned away", icon: "lock-closed", value: -turnedAway });

  // Money
  const ticketRevenue = Math.round(
    (homeAttendance * promo.revenue + awayFans) * price * ctx.revenueMult * ctx.ge.ticketYield * (1 + ctx.stadiumStars * 0.02),
  );
  const spendRate = Math.max(0.1, 1.6 - (conc / autoConc) * 0.8);
  const perFan = conc * spendRate * ctx.ge.foodSpendMult;
  const serving = ctx.ge.servingCapacity + ctx.capacity * 0.6 + ctx.stadiumStars * 1500 + (ctx.sideServing || 0);
  const served = Math.min(attendance, serving);
  const queue = attendance > 0 ? served / attendance : 1;
  const concessionRevenue = Math.round((served * perFan + (attendance - served) * perFan * 0.25) * (1 + ctx.stadiumStars * 0.02));
  const corpSeats = ctx.ge.hospitalitySeats + ctx.execBoxes * 240;
  const corpFill = clamp(segments.corporate / Math.max(1, ctx.fans.base * SEGMENTS.corporate.share * 0.4), 0.3, 1);
  const hospitalityRevenue = Math.round(corpSeats * corpFill * price * 3.5);
  const parking = Math.round(Math.min(ctx.ge.parkingSpaces, attendance * 0.25) * 12);
  const fanZone = Math.round(ctx.ge.fanZoneLevel * attendance * 0.12 * 3);
  const shop = Math.round(ctx.ge.shopLevel * attendance * 0.6);
  const museum = Math.round(ctx.ge.museumLevel * 300 * 15);
  const buildingsRevenue = parking + fanZone + shop + museum;
  const ratio = price / autoPrice;
  // Stewards, police and turnstile staff: paid per head, less with a good secretary
  const stewarding = Math.round(attendance * price * 0.06 * (1 - (ctx.secretaryStars || 0) * 0.03));
  return {
    stewarding,
    toilets: ctx.toiletCapacity ? Math.min(1, (ctx.toiletCapacity + ctx.capacity * 0.75) / Math.max(1, attendance)) : 1,
    servingCapacity: Math.round(serving),
    toiletCapacity: Math.round((ctx.toiletCapacity || 0) + ctx.capacity * 0.75),
    price,
    autoPrice,
    concessionPrice: conc,
    autoConcession: autoConc,
    promo: t.promo || ctx.promoKey || "none",
    demand: ctx.capacity ? demand / ctx.capacity : 0,
    demandFans: Math.round(demand),
    fill: ctx.capacity ? attendance / ctx.capacity : 0,
    attendance,
    homeAttendance,
    awayFans,
    turnedAway,
    capacity: ctx.capacity,
    soldOut: turnedAway > 0,
    segments,
    reasons: reasonList,
    weather: ctx.weatherKey,
    queue,
    ticketRevenue,
    concessionRevenue,
    hospitalityRevenue,
    buildingsRevenue,
    buildingLines: { parking, fanZone, shop, museum },
    total: ticketRevenue + concessionRevenue + hospitalityRevenue + buildingsRevenue,
    fanMood: ratio <= 0.8 ? "Delighted" : ratio <= 1.05 ? "Happy" : ratio <= 1.3 ? "Grumbling" : "Furious",
  };
}

export const computeAttendance = (state, match, ticketing = state.ticketing) =>
  attendanceFromContext(attendanceContext(state, match), ticketing);

export function nextHomeMatch(state) {
  return (state.matches || [])
    .filter((m) => !m.played && !m.isFriendly && m.homeTeam === state.playerTeam && !isNeutral(m))
    .sort((a, b) => a.week - b.week)[0] || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Moods
// ─────────────────────────────────────────────────────────────────────────────

const resultOf = (m, teamId) => {
  const home = m.homeTeam === teamId;
  const f = home ? m.homeScore : m.awayScore;
  const a = home ? m.awayScore : m.homeScore;
  return { f, a, won: f > a, lost: f < a };
};

/** Mood reaction to one home match day (crowd experience). */
export function matchdayMoodEffects(fans, att) {
  const seg = { ...fans.segments };
  const bump = (k, v) => (seg[k] = { ...seg[k], mood: clamp((seg[k]?.mood ?? 55) + v, 0, 100) });
  const drivers = [];
  if (att.queue < 0.75) {
    bump("families", -2.5);
    bump("casuals", -1.5);
    drivers.push({ label: "Long food queues", delta: -2 });
  }
  if ((att.toilets ?? 1) < 1) {
    bump("families", -1.5);
    bump("corporate", -1);
    drivers.push({ label: "Toilet queues", delta: -1.5 });
  }
  if (att.turnedAway > att.capacity * 0.08) {
    bump("casuals", -1);
    drivers.push({ label: "Fans locked out of a sell-out", delta: -1 });
  }
  const promo = PROMOTIONS[att.promo];
  Object.entries(promo?.mood || {}).forEach(([k, v]) => bump(k, v));
  if (promo?.mood) drivers.push({ label: `${promo.name} promotion`, delta: 2 });
  if (att.fanMood === "Furious") {
    FAN_SEGMENT_KEYS.forEach((k) => bump(k, -1.5 * SEGMENTS[k].price));
    drivers.push({ label: "Ticket prices", delta: -3 });
  }
  return { ...fans, segments: seg, drivers: [...drivers, ...(fans.drivers || [])].slice(0, 12) };
}

/**
 * Weekly mood + fan base update. `doneWeek` is the week just completed.
 */
export function weeklyFans(state, doneWeek) {
  const team = state.teams.find((t) => t.id === state.playerTeam);
  if (!team) return state.fans;
  const fans = state.fans || createFans(team);
  const rep = team.reputation ?? 60;
  const seg = {};
  const drivers = [];
  const ge = groundEffects(state.ground);
  const sm = stadiumMood(state.stadium);

  // Results
  const my = (state.matches || []).filter((m) => m.played && m.week === doneWeek && (m.homeTeam === team.id || m.awayTeam === team.id));
  let resultDelta = 0;
  my.forEach((m) => {
    const r = resultOf(m, team.id);
    const opp = teamById(state, m.homeTeam === team.id ? m.awayTeam : m.homeTeam);
    const derby = isDerby(team, opp) ? 1.5 : 1;
    const big = m.isFriendly ? 0.25 : m.isCup ? 1.2 : 1; // fans shrug off friendlies
    const d = (r.won ? 3.5 + Math.min(3, r.f - r.a) * 0.6 : r.lost ? -4 - Math.min(3, r.a - r.f) * 0.7 : -0.3) * derby * big;
    resultDelta += d;
    drivers.push({ label: `${r.won ? "Win" : r.lost ? "Defeat" : "Draw"} ${r.f}-${r.a} vs ${opp?.name || m.opponentName || "opponent"}${derby > 1 ? " (derby)" : ""}`, delta: Math.round(d * 10) / 10 });
  });

  // Table vs expectation (reputation rank)
  const n = state.league?.length || state.teams.length;
  const played = state.league?.find((e) => e.teamId === team.id)?.played || 0;
  const pos = require("./standings").standingPosition(state.league, team.id);
  const expected = [...state.teams].sort((a, b) => (b.reputation || 0) - (a.reputation || 0)).findIndex((t) => t.id === team.id) + 1;
  let tableDelta = 0;
  if (played >= 4 && pos > 0) {
    tableDelta = clamp((expected - pos) * 0.15, -1.2, 1.2);
    if (Math.abs(tableDelta) >= 0.5) drivers.push({ label: `${tableDelta > 0 ? "Above" : "Below"} expectations (${ordinal(pos)})`, delta: Math.round(tableDelta * 10) / 10 });
  }

  // Prices
  const ctxWealth = leagueWealth(state.teams);
  const t = state.ticketing || defaultTicketing();
  const auto = autoTicketPrice(ctxWealth, rep);
  const ratio = t.mode === "manual" && t.price > 0 ? t.price / auto : 1;
  const priceDelta = ratio > 1.08 ? -(ratio - 1) * 3 : ratio < 0.92 ? (1 - ratio) * 2 : 0;
  if (priceDelta) drivers.push({ label: priceDelta < 0 ? "Ticket prices too high" : "Cheap tickets", delta: Math.round(priceDelta * 10) / 10 });

  // Transfers
  const seen = new Set(fans.seenTransfers || []);
  const avg = (() => {
    const top = [...team.players].sort((a, b) => b.overall - a.overall).slice(0, 16);
    return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  })();
  let transferDelta = 0;
  const newSeen = [];
  (state.transferHistory || []).forEach((tr) => {
    if ((tr.type !== "IN" && tr.type !== "OUT") || tr.season !== state.currentSeason) return;
    const key = `${tr.type}_${tr.playerId}_${tr.season}_${tr.week}`;
    if (seen.has(key)) return;
    newSeen.push(key);
    const o = tr.overall || 0;
    if (tr.type === "IN" && o >= avg + 1) {
      transferDelta += Math.min(4, 1 + (o - avg) * 0.3);
      drivers.push({ label: `Signed ${tr.playerName}`, delta: Math.round(Math.min(4, 1 + (o - avg) * 0.3) * 10) / 10 });
    } else if (tr.type === "OUT" && o >= avg + 2) {
      transferDelta -= Math.min(5, 1.5 + (o - avg) * 0.35);
      drivers.push({ label: `Sold ${tr.playerName}`, delta: -Math.round(Math.min(5, 1.5 + (o - avg) * 0.35) * 10) / 10 });
    }
  });

  const welfare = staffStars(staffRating(state, "welfareOfficer"));
  const community = COMMUNITY_MOOD[budgetIndex(state, "community")] + welfare * 0.04;
  if (community > 0.2) drivers.push({ label: "Community work", delta: Math.round(community * 10) / 10 });

  // Sponsors with a fan trait pull on the mood every week they're signed
  const sf = sponsorFanEffects(state);
  if (sf.deals.length) {
    const net = sf.deals.reduce((a, d) => a + d.perWeek, 0);
    const names = sf.deals.map((d) => d.name).join(", ");
    if (Math.abs(net) >= 0.05) drivers.push({ label: `Sponsors: ${names}`, delta: Math.round(net * 10) / 10 || (net > 0 ? 0.1 : -0.1) });
  }
  FAN_SEGMENT_KEYS.forEach((k) => {
    const d = SEGMENTS[k];
    const cur = fans.segments?.[k]?.mood ?? 55;
    const baseline = 52 + Math.min(25, (ge.mood[k] || 0) + (sm[k] || 0)) * 0.9;
    let m = cur;
    m += resultDelta * d.result + tableDelta * d.result + priceDelta * d.price + transferDelta * d.transfer;
    m += sf.seg[k] || 0;
    m += (baseline - m) * 0.07;
    if (k === "families") m += community;
    if (k === "core") m += community * 0.5;
    seg[k] = { mood: Math.round(clamp(m, 0, 100) * 10) / 10 };
  });

  const nextFans = { ...fans, segments: seg };
  const overall = overallMood(nextFans);

  // Fan base: mood, success and community buildings; anchored to reputation
  const anchor = fanBaseFor(rep, leagueLevel(state));
  let growth = ((overall - 55) / 45) * 0.003 + ge.fanGrowth + (resultDelta > 0 ? 0.0006 : 0);
  let base = fans.base * (1 + growth);
  base = clamp(base, anchor * 0.35, anchor * 3.5);
  base += (anchor - base) * 0.002;

  const history = [...(fans.moodHistory || []), {
    season: state.currentSeason,
    week: doneWeek,
    overall: Math.round(overall * 10) / 10,
    base: Math.round(base),
    segments: Object.fromEntries(FAN_SEGMENT_KEYS.map((k) => [k, Math.round(seg[k].mood)])),
  }].slice(-160);

  return {
    ...nextFans,
    base: Math.round(base),
    moodHistory: history,
    drivers: [...drivers.map((x) => ({ ...x, season: state.currentSeason, week: doneWeek })), ...(fans.drivers || [])].slice(0, 14),
    seenTransfers: [...(fans.seenTransfers || []), ...newSeen].slice(-80),
  };
}

/** End-of-season fan base swing from the final position. */
export function seasonFans(fans, { position, totalTeams, competition, season }) {
  if (!fans) return fans;
  let mult = 1;
  let note = "";
  if (competition && /promot/i.test(competition)) (mult = position === 1 ? 1.14 : 1.1), (note = position === 1 ? "Champions — promoted!" : "Promoted");
  else if (position === 1) (mult = 1.08), (note = "Champions!");
  else if (competition && /champions|europa|conference/i.test(competition)) (mult = 1.04), (note = `Qualified for ${competition}`);
  else if (competition && /relegat/i.test(competition)) (mult = 0.9), (note = "Relegated");
  else if (position && totalTeams && position > totalTeams * 0.75) (mult = 0.97), (note = "Poor season");
  const att = (fans.attendance || []).filter((a) => a.season === season);
  const avgAtt = att.length ? Math.round(att.reduce((s, a) => s + a.attendance, 0) / att.length) : 0;
  const seg = {};
  FAN_SEGMENT_KEYS.forEach((k) => {
    const m = fans.segments[k]?.mood ?? 55;
    seg[k] = { mood: Math.round((m + (55 - m) * 0.25 + (mult - 1) * 60) * 10) / 10 };
  });
  return {
    ...fans,
    base: Math.round(fans.base * mult),
    segments: seg,
    seasons: [...(fans.seasons || []), { season, position, avgAttendance: avgAtt, homeGames: att.length, baseEnd: Math.round(fans.base * mult), mood: Math.round(overallMood(fans)), note }].slice(-20),
  };
}

/** Fan mood (-0.5..0.5) for dynamics.fanMood / ticketing form. */
export const fansSentiment = (fans) => clamp((overallMood(fans) - 55) / 80, -0.5, 0.5);

/**
 * Home advantage as named parts (shown before kick-off): the crowd you
 * actually pull, how loud they are, the pitch and the dressing rooms.
 * Away sides get a flat 0.4 like before.
 */
export function homeAdvantage(state, match) {
  let att = 0;
  try {
    att = computeAttendance(state, match).attendance;
  } catch (e) {
    att = capacityOf(state.stadium) * 0.8;
  }
  const seg = state.fans?.segments || {};
  const loud = ((seg.ultras?.mood ?? 55) * 0.4 + (seg.core?.mood ?? 55) * 0.6 - 55) / 45;
  const sm = stadiumMood(state.stadium);
  const ge = groundEffects(state.ground);
  const parts = [
    { key: "crowd", label: "Crowd", value: clamp(att / 40000, 0, 1.25) },
    { key: "atmosphere", label: "Atmosphere", value: clamp(loud * 0.35 + (sm.ultras || 0) / 60, -0.35, 0.45) },
    { key: "pitch", label: "Pitch", value: pitchHomeEdge(state) },
    { key: "changing", label: "Dressing rooms", value: (ge.changingRooms || 0) * 0.05 },
  ].map((p) => ({ ...p, value: Math.round(p.value * 100) / 100 }));
  const total = Math.round(clamp(parts.reduce((s, p) => s + p.value, 0), 0, 2.4) * 100) / 100;
  return { total, parts, attendance: att };
}

/** Fans the toilets and food stalls can cope with on a matchday (ground buildings + the stands' own concourses). */
export function matchdayCapacities(state) {
  const ge = groundEffects(state.ground);
  const cap = capacityOf(state.stadium);
  const stars = staffStars(staffRating(state, "stadiumManager"));
  const side = (state.sideIncome || []).reduce((a, x) => a + (x.serving || 0), 0);
  return { toilets: Math.round(ge.toiletCapacity + cap * 0.75), serving: Math.round(ge.servingCapacity + cap * 0.6 + stars * 1500 + side) };
}
