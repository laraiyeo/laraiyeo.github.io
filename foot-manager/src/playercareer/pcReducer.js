/**
 * pcReducer.js — the player career around the ordinary career.
 *
 * gameState.gameReducer hands every action of a player career to
 * `pcReducer(state, action, inner)`; `inner` is the reducer every career uses.
 * The club, the league, the cups and the transfers go on as ever; what a
 * manager would be asked is answered by the club itself (keepHouse), and what
 * belongs to the player happens here: his matches, his weeks and his moves.
 */
import { ARCHETYPE, PATHS, ROLE_KIND } from "./pcData";
import {
  addFans, addXp, applyHero, attrCap, autoSpend, careerTotals, clamp, countLine, createHero, form, growthOf, hasPerk, isKeeper, kindOf, mended, money, myClub, myPlayer, overallOf, pcMail, pickPerk, post, raiseAttr, roll, seasonLine, shiftTraits, undoSpend,
} from "./pcCore";
import { answerManager, askManager, takeBack } from "./pcTalk";
import { CLUB_SHAPES, createHeroMatch, finishHero, heroDay, isBigMatch, simHero } from "./pcMatch";
import { answerEvent, boots, buy, checkAchievements, closeGoals, comforts, doActivity, doDrill, gainXp, matchFans, moveHome, rollEvent, sell, setBigCheck, setGoals, withMe } from "./pcLife";
import { lifeAct } from "./lifeActs";
import { devPc } from "./pcDev";
import { clubStrength, closeContract, contractFrom, payMatch, paySeason, payTrophies, propose, raiseNow, requestBlock } from "./pcContract";
import { closeRivals, ensureRivals, leaveRivals, mendRivals } from "./pcRivals";
import { closeSpell, openSpell, spellsOf, weeksOf, withSpells } from "./pcSpells";
import { HONOUR_XP, leagueWeight, oldHonours, payHonours, seasonXp } from "./pcXp";
import { answerPress, askBefore, askPress, promiseLeft, promisesAfter, promisesEnd } from "./pcPress";
import { aimOffer, answerSponsor, changeAgent, freeAgentOffers, offersWeek, refuse, request, setAim, sponsorsWeek } from "./pcAgent";
import { countDrill, countMatch, learn, wearPerk } from "./pcPerks";
import { callUps, nationDone, nationTeams, nationTie, simCup, summerCall } from "./pcNation";
import { AGENT, MATCH_AIMS } from "./pcData";
import { crowdOf, mediaOf, noteRecords, sharpWeek, track } from "./pcGrowth";
import { answerChallenge, challengeEnd, challengeWeek, knockAfter, knockWeek, midSeason, peopleAfter, treat, wantsWeek } from "./pcPeople";
import { BADGE_DEFINITIONS } from "../utils/badgeSystem";
import { diff } from "../utils/difficulty";
import { getSeasonLength, getUserMatchForWeek } from "../utils/weekFlow";
import { contractYearsFor } from "../utils/contracts";
import { AWARD_DEFS, awardStanding } from "../utils/awards";
import { clubCaptain } from "../engine/matchEvents";

export const PC = {
  DRILL: "PC_DRILL", ACTIVITY: "PC_ACTIVITY", SPEND: "PC_SPEND", AUTO_SPEND: "PC_AUTO_SPEND", UNSPEND: "PC_UNSPEND", PERK: "PC_PERK", BUY: "PC_BUY", SELL: "PC_SELL", HOME: "PC_HOME", BOOTS: "PC_BOOTS", SPONSOR: "PC_SPONSOR", AGENT: "PC_AGENT",
  REFUSE: "PC_REFUSE", HAGGLE: "PC_HAGGLE", SIGN: "PC_SIGN", REQUEST: "PC_REQUEST", AIM: "PC_AIM", EVENT: "PC_EVENT", PRESS: "PC_PRESS", NATION: "PC_NATION_RESULT", NATION_SKIP: "PC_NATION_SKIP", RETURN: "PC_RETURN", RETIRE: "PC_RETIRE", POSITION: "PC_POSITION", NUMBER: "PC_NUMBER",
  CHALLENGE: "PC_CHALLENGE", TREAT: "PC_TREAT", SEEN: "PC_SEEN", LOOK: "PC_LOOK", LIFE: "PC_LIFE", WEAR: "PC_WEAR", DEV: "PC_DEV", TALK: "PC_TALK",
};
export const isPcAction = (t) => typeof t === "string" && t.startsWith("PC_");

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
const nextMatch = (state) => (state.matches || []).filter((m) => !m.played && (same(m.homeTeam, state.playerTeam) || same(m.awayTeam, state.playerTeam))).sort((a, b) => (a.week || 0) - (b.week || 0))[0];
setBigCheck((state) => { const m = nextMatch(state); return !!m && isBigMatch(state, m); });

// ── The club looks after itself ──────────────────────────────────────────────
const KEPT_MAIL = new Set(["cup", "award", "totw", "loan"]);
/** The club's own sponsors: the board's letters, not his. (Saves from before still have some.) */
const clubDeal = (m) => !m.pc && m.type === "sponsor";
function keepHouse(prev, state) {
  let s = state;
  const pc = s.pc, club = s.teams?.find((t) => t.id === s.playerTeam);
  if (!club) return s;
  const patch = {};
  // Nothing here is for him to decide
  if (s.pendingEvent) patch.pendingEvent = null;
  if (s.sacked) patch.sacked = null;
  if (s.jobReview) patch.jobReview = null;
  if (s.insolvency) patch.insolvency = null;
  if ((s.managerTrust ?? 60) < 45 || s.managerTrust > 85) patch.managerTrust = clamp(s.managerTrust ?? 60, 45, 85);
  if (s.tournamentEntry) patch.tournamentEntry = null;
  if (s.tournament) patch.tournament = null; // (a Club World Cup is played out with the others)
  // The manager's letters: only what a player would read stays
  if (s.mailbox !== prev?.mailbox || (s.mailbox || []).some(clubDeal)) {
    const old = new Set((prev?.pc ? prev.mailbox || [] : []).map((m) => m.id));
    const box = (s.mailbox || []).filter((m) => m.pc || (old.has(m.id) && !clubDeal(m)) || (!/badges? earned/i.test(m.subject || "") && KEPT_MAIL.has(m.type) && !m.requiresReply && !/loan/i.test(m.type) && !m.choices)).map((m) => (m.pc || !(m.requiresReply || m.choices) ? m : { ...m, requiresReply: false, choices: undefined }));
    if (box.length !== s.mailbox.length) patch.mailbox = box;
  }
  // Coins: what the club bought or built is not his doing (trophies are)
  const book = s.coinBook, was = prev?.coinBook?.earned;
  if (book?.earned && book.earned !== was) {
    const had = new Set((was || []).map((e) => e.id)), kept = book.earned.filter((e) => had.has(e.id) || !/^(star|grad|seats|obj)/.test(e.key || ""));
    if (kept.length !== book.earned.length) patch.coinBook = { ...book, earned: kept };
  }
  if (Object.keys(patch).length) s = { ...s, ...patch };

  // The squad: he's always in it, everyone else's deal is renewed in good time, and the club never runs dry
  let me = club.players.find((p) => p.id === pc.heroId), players = club.players, dirty = false;
  if (!me) {
    me = findHero(s) || findHero(prev);
    if (me) {
      players = [...players, { ...me, teamId: club.id, teamName: club.name, loanedOut: undefined, isLoan: undefined }];
      dirty = true;
    }
  }
  players = players.map((p) => {
    if (p.id === pc.heroId) {
      const n = applyHero(p, s.pc, s.currentSeason);
      if (n !== p) dirty = true;
      return n;
    }
    if (!p.isLoan && !p.retiring && (p.contract ?? 3) <= 1) {
      dirty = true;
      return { ...p, contract: 1 + contractYearsFor(p.age) };
    }
    return p;
  });
  const floor = Math.max(1e6, Math.round((club.reputation || 60) * 40000)), poor = (club.budget || 0) < floor;
  // (armband and set pieces: nobody is named, so the highest overall has them, see engine/matchEvents.js)
  const named = club.captain || club.penaltyTaker || club.freeKickTaker || club.cornerTaker;
  if (dirty || poor || named || club.pcShape !== shapeOf(s))
    s = { ...s, teams: s.teams.map((t) => (t.id === club.id ? { ...t, players, budget: poor ? floor : t.budget, pcShape: shapeOf(s), savedLineup: null, captain: null, penaltyTaker: null, freeKickTaker: null, cornerTaker: null } : t.players?.some((p) => p.id === pc.heroId) ? { ...t, players: t.players.filter((p) => p.id !== pc.heroId) } : t)) };
  if ((s.freeAgents || []).some((p) => p.id === pc.heroId)) s = { ...s, freeAgents: s.freeAgents.filter((p) => p.id !== pc.heroId) };
  if ((s.retiredIds || []).some((id) => same(id, pc.heroId))) s = { ...s, retiredIds: s.retiredIds.filter((id) => !same(id, pc.heroId)) };
  return s;
}
const shapeOf = (s) => {
  const list = CLUB_SHAPES[s.pc.role] || ["4-3-3"];
  return list[Math.floor(roll(s.playerTeam, s.pc.role) * list.length)];
};
function findHero(state) {
  for (const t of state?.teams || []) {
    const p = t.players?.find((x) => x.id === state.pc?.heroId);
    if (p) return p;
  }
  return null;
}

// ── After a match ────────────────────────────────────────────────────────────
const compOf = (m) => (m?.isFriendly ? "Friendly" : m?.isCup ? m.competition || "Cup" : "League");
/** What a match does for him: XP, trust, fans, bonuses, the papers. `h` = finishHero().hero */
export function afterMatch(state, h, { comp = "League", nation = false, opponent } = {}) {
  let s = state;
  const pc = s.pc, st = h.stats, done = h.aims.filter((a) => a.done), league = clubStrength(s);
  const line = { id: h.matchId, s: s.currentSeason, w: s.currentWeek, ...(nation ? {} : { t: s.playerTeam }), opp: opponent || h.opponent, us: h.us, them: h.them, won: h.won, drew: h.drew, started: h.started, played: h.played, minutes: h.minutes, rating: h.rating, goals: st.goals, assists: st.assists, saves: st.saves, stats: { yellow: st.yellow, red: st.red, won: st.won, dribbles: st.dribbles, keyPasses: st.keyPasses, shots: st.shots, onTarget: st.onTarget, penSaves: st.penSaves || 0, against: st.against ?? h.them }, motm: h.motm, comp, why: h.why, ...(nation ? { nation: true } : {}) };
  if (!h.played) {
    // Watching teaches a little, and waiting quietly is noticed
    const r = gainXp(s, h.why?.startsWith("Injured") ? 4 : 12, { src: "m" });
    s = setPc(r.state, { log: [line, ...pc.log].slice(0, 80), manager: clamp(pc.manager + (h.rested || h.why?.startsWith("Injured") || h.why?.startsWith("Suspended") ? 0 : 0.6), 0, 100), edge: 0 });
    return setPc(promisesAfter(s, h).state, { last: { ...h, xp: r.gained, fans: 0, bonus: 0, manager: 0, comp, nation } });
  }
  const aimXp = done.reduce((a, x) => a + x.xp, 0), xp = 24 + h.minutes * 0.4 + Math.max(0, (h.rating - 6) * 24) + st.goals * 24 + st.assists * 18 + st.saves * 5 + st.won * 4 + (h.motm ? 40 : 0) + (h.won ? 8 : 0) + aimXp * 0.7;
  const r = gainXp(s, xp * (h.big ? 1.15 : 1), { src: "m" });
  s = r.state;
  // The clauses in his contract: friendlies and his country pay nothing
  const fans = matchFans(s, h), paid = nation || comp === "Friendly" ? { state: s, sum: 0, lines: [] } : payMatch(s, { ...h, opponent: line.opp }), bonus = paid.sum;
  s = paid.state;
  let trust = nation ? 0 : (h.rating - 6.75) * 2.1 + done.length * 0.6 - (h.aims.length - done.length) * 0.25 - (st.red ? 4 : 0);
  trust = clamp(trust * (trust > 0 ? diff(s, "trustUp") : diff(s, "trustDown")) * (trust < 0 && hasPerk(pc, "thickskin") ? 0.5 : 1) * (trust > 0 ? clamp(1.25 - (pc.manager - 45) / 60, 0.2, 1.2) : 1), -8, 6);
  const hat = st.goals >= 3;
  s = setPc(s, {
    log: [line, ...s.pc.log].slice(0, 80), followers: Math.max(50, s.pc.followers + fans), manager: clamp(s.pc.manager + trust, 0, 100), team: clamp(s.pc.team + (h.rating - 6.7) * 0.8 + st.assists * 0.5, 0, 100),
    hats: (s.pc.hats || 0) + (hat ? 1 : 0), edge: 0, ...(nation || comp === "Friendly" ? {} : { tally: { ...s.pc.tally, [line.s]: countLine(s.pc.tally?.[line.s] || {}, line) } }),
  });
  s = withMe(s, (p) => ({ morale: clamp(Math.round((p.morale ?? 75) + (h.rating - 6.6) * 2.4 * (h.rating < 6.6 && hasPerk(pc, "thickskin") ? 0.5 : 1) + (h.won ? 1 : -0.5)), 10, 100) }));
  // The match itself only counts clean sheets for keepers: a defender's is as much his
  if (!nation && comp !== "Friendly" && h.them === 0 && h.minutes >= 60 && ["CB", "FB", "CDM"].includes(kindOf(s.pc)))
    s = withMe(s, (p) => { const l = p.statistics?.[s.currentSeason]; return l ? { statistics: { ...p.statistics, [s.currentSeason]: { ...l, cleanSheets: (l.cleanSheets || 0) + 1 } } } : {}; });
  const who = s.pc.short, opp = line.opp;
  if (hat) s = setPc(s, post(s.pc, s, "Sports pages", `HAT-TRICK! ${who} takes the match ball home after ${h.us}-${h.them} against ${opp}.`, "good"));
  else if (st.goals && s.pc.log.filter((l) => l.goals).length === 1) s = setPc(s, post(s.pc, s, "Sports pages", `First senior goal for ${who}! It won't be the last.`, "good"));
  else if (h.motm) s = setPc(s, post(s.pc, s, "Sports pages", `${who} runs the show against ${opp}: man of the match with ${h.rating.toFixed(1)}.`, "good"));
  else if (st.red) s = setPc(s, post(s.pc, s, "Sports pages", `Early bath: ${who} sees red against ${opp}.`, "bad"));
  else if (h.rating >= 7.8) s = setPc(s, post(s.pc, s, pickFan(h), [`${who} is playing a different sport.`, `That's my ${s.pc.nationality} king.`, `Give ${who} the ball and get out of the way.`, `Naming the dog ${who.split(" ").pop()}. The cat too.`, `I've watched that back nine times. It's still good.`, `${who} should be charging us extra.`][Math.floor(roll(h.matchId, "f") * 6)], "good"));
  else if (h.rating < 5.8) s = setPc(s, post(s.pc, s, pickFan(h), [`Is ${who} wearing the right boots?`, `Has anyone told ${who} which way we're kicking?`, `I could have played like ${who} today. I'm 54.`, `${who} had a quiet one. So did my phone. I turned it off.`, `Everybody has a bad day. Can ${who} have it on a Tuesday?`, `Still love you, ${who}. But no.`][Math.floor(roll(h.matchId, "f") * 6)], "bad"));
  // What he said before the match, and whether they want him at the microphones now
  const word = promisesAfter(s, h);
  s = askPress(word.state, { ...h, opponent: line.opp }, { comp, nation, said: word.said });
  s = peopleAfter(s, h, { nation });
  s = noteRecords(s, line);
  s = countMatch(s, h);
  s = knockAfter(s, h);
  // Badges won today (the result has already put them on him)
  const had = pc.badgesSeen || {}, mine = myPlayer(s)?.badges || {}, won = Object.entries(mine).filter(([id, lv]) => had[id] !== lv).map(([id, lv]) => ({ id, level: String(lv).toLowerCase() }));
  if (won.length) {
    s = setPc(s, { badgesSeen: { ...mine } });
    if (pc.badgesSeen || pc.log.length < 2) s = setPc(s, post(s.pc, s, "Badges", `${who}: ${won.map((b) => `${BADGE_DEFINITIONS[b.id]?.name} (${b.level})`).join(", ")}.`, "good"));
  }
  return setPc(s, { last: { ...h, xp: r.gained, ups: r.ups, fans, bonus, clauses: paid.lines, manager: Math.round(trust * 10) / 10, comp, nation, badges: won, aims: h.aims.map((a) => ({ ...a, text: MATCH_AIMS.find((x) => x.id === a.id)?.text })) } });
}
const FANS = ["@northstandnoise", "@offsidetrapped", "@pieandaprayer", "@backpostbarry", "@terracetalk", "@threeatthebacks"];
const pickFan = (h) => FANS[Math.floor(roll(h.matchId, "who") * FANS.length)];

/** A match of his club he hasn't played: played out with the computer on the stick. */
function playOut(state, match, inner) {
  const m = createHeroMatch(state, match);
  simHero(m);
  const f = finishHero(m);
  return clubMatch(state, f, inner);
}
function clubMatch(state, f, inner) {
  const match = state.matches.find((m) => m.id === f.result.matchId);
  if (!match || match.played) return state;
  let s = inner(state, { type: "FINALIZE_MATCHDAY", payload: f.result });
  if (s === state) return state;
  s = keepHouse(state, s);
  // Knocks and bans count down per match: his own were set by the result
  return afterMatch(s, f.hero, { comp: compOf(match), opponent: f.hero.opponent });
}

// ── The week ─────────────────────────────────────────────────────────────────
function weekLife(prev, state) {
  let s = state;
  const pc0 = s.pc, c = comforts(pc0), a = AGENT[pc0.agent] || AGENT.uncle, inc = diff(s, "income");
  const mins = (pc0.log || []).filter((l) => l.s === prev.currentSeason && l.w === prev.currentWeek).reduce((t, l) => t + (l.minutes || 0), 0), drills = pc0.week?.key === `${prev.currentSeason}:${prev.currentWeek}` ? pc0.week.drills || 0 : 0;
  const wage = Math.round((pc0.contract?.wage || 0) * inc * (1 - a.cut)), sp = (pc0.sponsors || []).reduce((t, x) => t + x.pay, 0);
  // Followers: a slow drift with the club's size, more when he's in form
  const drift = Math.round(pc0.followers * (0.0015 + clamp((form(pc0) - 6.8) * 0.0025, -0.003, 0.004)) + 20);
  s = setPc(s, {
    cash: pc0.cash + wage + sp, earned: (pc0.earned || 0) + wage + sp, followers: addFans(pc0, drift), manager: clamp(pc0.manager + (50 - pc0.manager) * 0.022, 0, 100), team: clamp(pc0.team + (50 - pc0.team) * 0.015 + (pc0.traits.heart > 50 ? 0.3 : 0), 0, 100),
    crowd: crowdOf(pc0) + (50 - crowdOf(pc0)) * 0.015, media: mediaOf(pc0) + (50 - mediaOf(pc0)) * 0.025, sharp: sharpWeek(pc0, mins, drills, (myPlayer(prev)?.injured || 0) > 0),
    week: { key: `${s.currentSeason}:${s.currentWeek}`, drills: 0, acts: 0, done: [] }, income: { wage, sponsors: sp, agent: Math.round((pc0.contract?.wage || 0) * inc * a.cut) },
  });
  s = withMe(s, (p) => ({
    fitness: clamp(Math.round((p.fitness ?? 90) + c.energy * 0.6 + 2 + (hasPerk(pc0, "sleeper") ? 6 : 0)), 20, 100), morale: clamp(Math.round((p.morale ?? 75) + (72 + c.mood - (p.morale ?? 75)) * 0.08), 5, 100),
    ...(p.injured > 2 && (c.heal || hasPerk(pc0, "bounceback")) && s.currentWeek % 2 === 0 ? { injured: p.injured - 1 } : {}),
  }));
  s = knockWeek(s, mins);
  s = wantsWeek(s, careerTotals(s));
  s = sponsorsWeek(s);
  s = offersWeek(s);
  s = callUps(s);
  s = ensureRivals(s);
  s = armband(s);
  s = syncHonours(s);
  s = midSeason(s, Math.round(getSeasonLength(s) / 2));
  s = challengeWeek(s);
  s = askBefore(s, nextMatch(s));
  s = rollEvent(s);
  return track(s);
}
/** The highest overall in the squad is the captain: his as soon as he is, and gone when somebody passes him. */
function armband(state, quiet = false) {
  const pc = state.pc, me = myPlayer(state), club = myClub(state), top = clubCaptain(club), on = !!me && same(top?.id, me.id), key = `${club?.id}|${state.currentSeason}|${on}`;
  if (!club || !me || on === !!pc.captain) return state;
  let s = setPc(state, { captain: on, capSaid: key, ...(on ? { flags: { ...pc.flags, captain: true } } : {}) });
  if (quiet || pc.capSaid === key) return s; // (said once a season, however often it changes hands)
  if (!on) return setPc(s, post(s.pc, s, club.name, `${top?.name} (${top?.overall}) wears the armband now.`, "info"));
  s = setPc(s, post(s.pc, s, club.name, `Our new captain: ${pc.short}.`, "good"));
  return pcMail(s, { id: `pc_cap_${club.id}_${state.currentSeason}`, subject: "The armband is yours", body: `The manager put it on your table at breakfast and walked off without a word. At ${me.overall} overall nobody in the squad is better, so you're the captain of ${club.name}.\n\nWhile you're the highest overall on the pitch you also take the penalties, the free kicks and the corners.`, type: "award" });
}
/** Everything he has won, from the records every career keeps. */
export function honoursOf(state) {
  const id = String(state.pc.heroId), out = [];
  (state.playerTrophies?.[id] || []).forEach((h) => out.push({ kind: "trophy", key: h.key, name: h.name, short: h.short, season: h.season, club: h.teamName, color: h.color }));
  (state.tournamentHonours?.[id] || []).forEach((h) => out.push({ kind: /_winner$/.test(h.award) ? "trophy" : "award", key: `${h.tid}_${h.award}`, name: h.name, short: h.name, season: h.season, club: h.teamName, color: h.color }));
  (myPlayer(state)?.awards || []).forEach((h, i) => (h.rank ?? 1) === 1 && out.push({ kind: "award", key: `aw_${h.season}_${h.award || h.key || i}`, name: h.name || AWARD_DEFS[h.award]?.name || h.short || h.award, short: h.short || AWARD_DEFS[h.award]?.name || h.name, season: h.season, club: (h.teamId != null && state.pc.clubs?.find((c) => same(c.teamId, h.teamId))?.name) || myClub(state)?.name, color: h.color || "#FFC94A" }));
  (state.pc.ownHonours || []).forEach((h) => out.push(h));
  return out;
}
/** The cabinet as it is now; what's new pays XP and clauses. `weight`: how much a league title counts (pcXp.leagueWeight). */
export function syncHonours(from, weight) {
  const state = payHonours(from, weight), list = honoursOf(state), old = new Set((state.pc.honours || []).map((h) => h.key));
  if (list.length === (state.pc.honours || []).length && list.every((h) => old.has(h.key))) return state;
  const fresh = list.filter((h) => h.kind === "trophy" && !old.has(h.key));
  let s = payTrophies(setPc(state, { honours: list }), fresh);
  if (fresh.length) s = setPc(s, { followers: addFans(s.pc, s.pc.followers * 0.06 + 5000 * fresh.length), trophyNews: fresh.map((h) => h.name), ...{ feed: post(s.pc, s, "Sports pages", `${s.pc.short} has another medal: ${fresh.map((h) => h.name).join(", ")}.`, "good").feed } });
  return s;
}

// ── The season's end ─────────────────────────────────────────────────────────
/** The best player in the world this season? { rank, score, won } */
export function goldenRank(state) {
  const pc = state.pc, l = seasonLine(state), ovr = overallOf(pc), gk = isKeeper(pc), def = ["CB", "FB", "CDM"].includes(kindOf(pc));
  if (l.apps < 15) return null;
  if (ovr < 80) return { score: 0, won: false, rank: Math.min(99, 30 + (80 - ovr) * 4) };
  const won = (pc.honours || []).filter((h) => h.season === state.currentSeason && h.kind === "trophy").length, stage = clamp((clubStrength(state) - 62) / 20, 0, 1.15);
  const score = ((l.rating - 6.8) * 20 + (gk ? l.cleanSheets * 0.55 : def ? l.cleanSheets * 0.6 + (l.goals + l.assists) * 0.8 : l.goals * 0.75 + l.assists * 0.5) + won * 5 + (ovr - 82) * 1.8) * (0.35 + stage * 0.65), best = 46 + roll(state.currentSeason, "gold") * 14;
  return { score: Math.round(score * 10) / 10, won: score >= best, rank: score >= best ? 1 : clamp(Math.round(1 + (best - score) * 0.9), 2, 99) };
}
function endSeason(state, inner, action) {
  let s = state;
  const season = s.currentSeason, club = myClub(s), pc0 = s.pc;
  // The last matches, the summer tournament if he hasn't played it
  s = playWeekOut(s, inner);
  s = summerCall(s);
  if (s.pc.cup) s = simCup(s, (x) => playNation(x));
  s = syncHonours(s);
  if (s.pc.challenge) s = challengeEnd(s);
  const level0 = leagueLevel(s), weight = leagueWeight(s), weeks = weeksOf(s, season), spells = spellsOf(s, season);
  const line = seasonLine(s), gold = goldenRank(s), goals = closeGoals(s);
  // Where he finished in every award, while the season's numbers are still there
  const races = racesOf(s);
  s = promisesEnd(goals.state);
  const duels = closeRivals(s);
  s = duels.state;
  if (gold?.won) {
    s = setPc(s, { golden: (s.pc.golden || 0) + 1, ownHonours: [...(s.pc.ownHonours || []), { kind: "award", key: `gold_${season}`, name: "World Player of the Year", short: "Golden player", season, club: club?.name, color: "#FFC94A" }], followers: addFans(s.pc, s.pc.followers * 0.3 + 400000) });
    s = setPc(s, post(s.pc, s, "Sports pages", `The best player on the planet: ${s.pc.short}. No arguments.`, "good"));
  }
  const record = { season, teamId: club?.id, club: club?.name, color: club?.teamColor || "", logo: club?.teamLogoUrl || "", league: s.leagueData?.leagueName || "", loan: !!pc0.loan, line, weeks, ...(spells.length > 1 ? { clubs: spells.map((x) => ({ teamId: x.club.teamId, name: x.club.name, color: x.club.color, logo: x.club.logo, loan: !!x.club.loan, line: x.line })) } : {}), ovr: overallOf(s.pc), level: s.pc.level, age: myPlayer(s)?.age, honours: honoursOf(s).filter((h) => h.season === season).map((h) => h.short || h.name), gold: gold?.rank || null, goals: goals.goals.map((g) => ({ text: g.text ? g.text : "", main: g.main, done: g.done, id: g.id })), duels: duels.lines, races };
  record.goals = (pc0.goals || []).map((g) => ({ text: g.text, main: g.main, done: !!goals.goals.find((x) => x.id === g.id)?.done }));
  s = setPc(s, { seasons: [record, ...(s.pc.seasons || [])].slice(0, 30), review: { ...record, seen: false } });

  const before = s;
  let t = inner(s, action);
  if (t === s) return state;
  const after = findHero(t), was = findHero(before);
  if (!after && was) {
    // (retired or released by the rollover: he decides that himself)
    const aged = (t.lastAgedYear ?? 0) > (before.lastAgedYear ?? 0);
    t = { ...t, teams: t.teams.map((x) => (x.id === t.playerTeam ? { ...x, players: [...x.players, { ...was, age: was.age + (aged ? 1 : 0), fitness: 100, retiring: undefined }] } : x)) };
  }
  // (the league title is only a medal now: its bonus belongs to the contract he won it under)
  s = syncHonours(keepHouse(before, t), weight);
  // Going up or down moves his wages, if his contract says so
  const con = s.pc.contract, step = level0 && leagueLevel(s) ? level0 - leagueLevel(s) : 0, k = step > 0 ? con?.up : step < 0 ? -(con?.down || 0) : 0;
  s = paySeason(s, season, { step, level: level0 });
  if (step > 0) s = payHonours(s, weight, [{ key: `up_${season}`, season, name: "Promotion", xp: HONOUR_XP.promotion }]);
  // (the season's awards are only handed out as it closes: into the review and the record with them)
  const won = { honours: honoursOf(s).filter((h) => h.season === season).map((h) => h.short || h.name), xp: seasonXp(s.pc, season) };
  s = setPc(s, { seasons: s.pc.seasons.map((r) => (r.season === season ? { ...r, ...won } : r)), review: s.pc.review ? { ...s.pc.review, ...won } : s.pc.review });
  if (k && !s.pc.loan) {
    s = setPc(s, { contract: { ...s.pc.contract, wage: Math.round((con.wage * (1 + k)) / 50) * 50 } });
    s = pcMail(s, { id: `pc_clause_${s.currentSeason}`, subject: step > 0 ? "Promotion: your wages go up" : "Relegation: your wages go down", body: `The clause in your contract: ${step > 0 ? "+" : "-"}${Math.round(Math.abs(k) * 100)}%. From this week it's ${money(s.pc.contract.wage)}.`, type: "general" });
  }
  s = newSeason(s);
  return track(s);
}
/** { award: { rank, gap } } for his record of the season. */
function racesOf(state) {
  try {
    return Object.fromEntries(Object.entries(awardStanding(state, state.pc.heroId)).filter(([, r]) => r.rank).map(([k, r]) => [k, { rank: r.rank, of: r.of, gap: r.gap || null }]));
  } catch {
    return {};
  }
}
const leagueLevel = (s) => s.world?.meta?.[s.world.userLeague]?.level || 0;
/** Legs go first: a little pace and stamina each year, from 31 to 36 on (growthOf). */
function age(state) {
  const me = myPlayer(state), pc = state.pc;
  const fade = growthOf(pc).fade;
  if (!me || me.age < fade || pc.agedAt === me.age) return state;
  const attrs = { ...pc.attrs }, k = me.age >= fade + 4 ? 3 : me.age >= fade + 2 ? 2 : 1, list = isKeeper(pc) ? ["reflexes", "diving", "acceleration"] : ["acceleration", "sprint", "stamina", "agility"];
  list.forEach((a) => (attrs[a] = Math.max(35, attrs[a] - k)));
  return setPc(state, { attrs, agedAt: me.age });
}
function newSeason(state) {
  let s = age(state);
  const pc = s.pc, me = myPlayer(s), last = pc.seasons?.[0];
  // A great year lifts what people think he can become
  if (last?.line.apps >= 18 && last.line.rating >= 7.5 && me?.age <= 27) s = setPc(s, { ceiling: Math.min(97, pc.ceiling + (last.line.rating >= 7.9 ? 2 : 1)) });
  else if (last?.line.apps >= 15 && last.line.rating < 6.45 && me?.age <= 25 && pc.ceiling > 74) s = setPc(s, { ceiling: pc.ceiling - 1 });
  s = setPc(s, { offers: [], refused: [], request: pc.request === "loan" ? null : pc.request, cupResult: null, week: { key: `${s.currentSeason}:${s.currentWeek}`, drills: 0, acts: 0, done: [] } });
  s = withMe(s, () => ({ fitness: 100 }));
  if (pc.loan) {
    const from = pc.loan.from;
    s = setPc(s, { loan: null, returnTo: { teamId: from.teamId, name: from.name, color: from.color, logo: from.logo }, contract: { ...pc.loan.contract, paid: pc.contract?.paid, paidKeys: pc.contract?.paidKeys } });
  }
  s = raiseNow(s);
  if ((s.pc.contract?.until || 0) < s.currentSeason && !s.pc.returnTo) s = freeAgentOffers(s);
  if ((me?.age || 20) >= 40) s = setPc(s, { mustRetire: true });
  s = setPc(s, { goals: [], honours: s.pc.honours });
  if (!s.pc.returnTo && !s.pc.mustSign) s = aimOffer(settle(s));
  return checkAchievements(s);
}
/** At the start of a season, or at a new club: goals and rivals. */
const settle = (state) => ensureRivals(setGoals(state));

function playWeekOut(state, inner) {
  let s = state, n = 0;
  while (n++ < 5) {
    const m = getUserMatchForWeek(s);
    if (!m || m.played) break;
    const t = playOut(s, m, inner);
    if (t === s) break;
    s = t;
  }
  return s;
}
function playNation(state) {
  const tie = nationTie(state);
  if (!tie) return state.pc.cup ? { ...state, pc: { ...state.pc, cup: null } } : state;
  const m = createHeroMatch(state, tie.match, { teams: nationTeams(state, tie), side: tie.home ? "home" : "away", day: tie.day, conditions: null, big: tie.cup, noAims: true });
  simHero(m);
  const f = finishHero(m);
  return nationDone(afterMatch(state, f.hero, { comp: tie.title, nation: true, opponent: tie.opp }), f.hero, f.result);
}

// ── A new club ───────────────────────────────────────────────────────────────
/** o: { teamId, rows, offer, back } — the hero leaves one squad and joins another. */
export function moveHero(prev, o, inner) {
  const from = myClub(prev), me = myPlayer(prev);
  if (!from || !me || same(o.teamId, from.id)) return prev;
  // What he leaves behind: the last medals, the rival for his place, and the old contract with what it paid
  const last = leaveRivals(syncHonours(prev)), played = seasonLine(prev).apps > 0, state = o.back || o.offer?.kind === "loan" ? last : closeContract(promiseLeft(last)), pc = state.pc;
  const without = { ...state, teams: state.teams.map((t) => (t.id === from.id ? { ...t, players: t.players.filter((p) => p.id !== me.id), budget: (t.budget || 0) + (o.offer?.fee || 0) } : t)) };
  let s = inner(without, { type: "TAKE_JOB", payload: { teamId: o.teamId, rows: o.rows || [], resign: true } });
  if (s === without || !same(s.playerTeam, o.teamId)) return prev;
  const to = s.teams.find((t) => t.id === s.playerTeam), season = s.currentSeason, week = s.currentWeek, taken = new Set(to.players.map((p) => Number(p.jerseyNumber)));
  const number = !taken.has(pc.number) ? pc.number : [9, 7, 10, 11, 17, 19, 20, 23, 27, 29, 33, 77, 88, 99].find((n) => !taken.has(n)) || 98;
  const hist = (me.teamHistory || []).map((h, i, a) => (i === a.length - 1 && !h.endSeason ? { ...h, endSeason: season, endWeek: week } : h));
  const offer = o.offer, loan = offer?.kind === "loan";
  let npc = {
    ...pc, number, manager: o.back ? 50 : clamp(52 + (overallOf(pc) - clubStrength(s)) * 0.8, 38, 66), team: 48, crowd: 50, challenge: null, captain: false, flags: { ...pc.flags, ...(pc.aim && same(pc.aim.teamId, to.id) ? { dream: true } : {}) }, mentor: null, offers: [], request: null, mustSign: false, returnTo: null, rivals: played ? [] : (pc.rivals || []).filter((r) => r.kind === "league"), signedAt: season, ...(o.back ? {} : { deal: { s: season, w: week } }),
    aim: pc.aim && same(pc.aim.teamId, to.id) ? null : pc.aim,
    clubs: [{ teamId: to.id, name: to.name, color: to.teamColor || "", logo: to.teamLogoUrl || "", ...openSpell(prev), ...(loan ? { loan: true } : {}), fee: offer?.fee || 0 }, ...(pc.clubs || []).map((c, i) => (i === 0 ? closeSpell(prev, c) : c))].slice(0, 30),
  };
  if (offer) npc.contract = loan ? { ...pc.contract } : contractFrom(state, offer);
  if (loan) npc.loan = { from: { teamId: from.id, name: from.name, color: from.teamColor || "", logo: from.teamLogoUrl || "" }, contract: pc.contract, until: season };
  if (offer?.signing) npc.cash += offer.signing;
  s = { ...s, pc: npc };
  const player = { ...me, teamId: to.id, teamName: to.name, teamColor: to.teamColor || "", teamLogoUrl: to.teamLogoUrl || "", teamHistory: [...hist, { teamId: to.id, teamName: to.name, teamColor: to.teamColor || "", teamLogoUrl: to.teamLogoUrl || "", startSeason: season, startWeek: week, ...(loan ? { loan: true } : {}) }], morale: clamp((me.morale ?? 75) + 8, 0, 100) };
  s = { ...s, teams: s.teams.map((t) => (t.id === to.id ? { ...t, players: [...t.players, player], budget: Math.max(1e6, (t.budget || 0) - (offer?.fee || 0)) } : t)) };
  if (offer && !o.back) s = { ...s, transferHistory: [...(s.transferHistory || []), { type: "AI", playerName: npc.short, playerId: me.id, fromTeam: from.name, fromTeamId: from.id, toTeam: to.name, toTeamId: to.id, amount: offer.fee || 0, ...(offer.kind === "free" ? { free: true } : {}), ...(loan ? { loan: true } : {}), position: me.position, overall: me.overall, age: me.age, season, week }] };
  s = keepHouse(null, s);
  const text = o.back ? `${npc.short} is back at ${to.name} after the loan.` : loan ? `${npc.short} joins ${to.name} on loan until the summer.` : `DONE DEAL: ${npc.short} signs for ${to.name}${offer?.fee ? ` for ${money(offer.fee)}` : " on a free"}.`;
  s = setPc(s, post(s.pc, s, "Transfer desk", text, "good"));
  if (!o.back) s = setPc(s, { signing: { teamId: to.id, name: to.name, color: to.teamColor || "", away: to.teamAwayColor || "", logo: to.teamLogoUrl || "", number, loan, fee: offer?.fee || 0, wage: npc.contract?.wage || 0, years: offer?.years || 0, league: s.leagueData?.leagueName || "" } });
  return armband(settle(syncHonours(s)));
}

// ── The reducer ──────────────────────────────────────────────────────────────
/** Saves from before: weeks and sums for his clubs, a start for the duels, and no medal paid twice. */
const renewed = (state) => oldHonours(mendRivals(withSpells(state)));
let depth = 0; // (the ordinary reducer calls itself: only the outermost action is his)

export function pcReducer(state, action, inner) {
  if (depth > 0) return inner(state, action);
  depth++;
  try {
    return outer(state, action, inner);
  } finally {
    depth--;
  }
}

function outer(state, action, inner) {
  const p = action.payload || {}, type = action.type;
  if (type === "INITIALIZE_GAME_WITH_DATA") {
    let s = inner(state, action);
    if (!p.playerCareer || !s?.playerTeam) {
      if (!s?.pc) return s;
      const { pc: _old, ...plain } = s; // (a manager career started over a player one)
      return plain;
    }
    const club = s.teams.find((t) => t.id === s.playerTeam), { pc, player } = createHero({ ...p.playerCareer, id: p.playerCareer.id || `pc_${Date.now().toString(36)}` }, club, { season: s.currentSeason, week: s.currentWeek });
    s = { ...s, pc, teams: s.teams.map((t) => (t.id === club.id ? { ...t, players: [...t.players, player] } : t)), mailbox: [] };
    s = setPc(s, post(s.pc, s, club.name, `Welcome ${pc.short}! Number ${pc.number}, and a lot of time ahead of him.`, "good"));
    s = pcMail(s, { subject: `Welcome to ${club.name}`, body: `Your first professional contract: ${money(pc.contract.wage)} a week until the end of season ${pc.contract.until}.\n\nTrain (three sessions a week), look after your energy, and make the manager trust you: that's what gets you on the pitch. On the pitch you play your own chances. What they are depends on your position, your team and your form.\n\nYour agent is ${AGENT[pc.agent].name}. You can do better, one day.`, type: "welcome" });
    return track(armband(settle(keepHouse(null, s))));
  }
  if (type === "LOAD_GAME") {
    let s = inner(state, action);
    if (!s?.pc || s.pc.retired) return s;
    s = learn(renewed({ ...s, pc: mended(s.pc) })); // (curl came later, and so did the perks learned by doing)
    // (saves from before the press conferences may have an old question waiting)
    return armband(s.pc.press && !s.pc.press.qs ? setPc(s, { press: null }) : s, true);
  }
  const whole = state?.pc ? mended(state.pc) : null;
  if (whole && whole !== state.pc) state = { ...state, pc: whole };
  if (whole && !whole.retired) state = renewed(state);
  if (!state?.pc || state.pc.retired) return isPcAction(type) ? (type === PC.RETIRE ? afterlife(state, p) : state) : inner(state, action);

  if (!isPcAction(type)) {
    if (type === "ADVANCE_WEEK") {
      let s = playWeekOut(state, inner);
      const t = inner(s, action);
      if (t === s || (t.currentWeek === s.currentWeek && t.currentSeason === s.currentSeason)) return keepHouse(state, t);
      return checkAchievements(weekLife(state, keepHouse(state, t)));
    }
    if (type === "FINALIZE_MATCHDAY") {
      if (!p.hero) return keepHouse(state, inner(state, action));
      const { hero, ...result } = p;
      let s = clubMatch(state, { result, hero }, inner);
      if (lastOne(s)) s = summerCall(s);
      return checkAchievements(syncHonours(s));
    }
    if (type === "ADVANCE_SEASON") return endSeason(state, inner, action);
    const s = inner(state, action);
    return s === state || !s?.pc ? s : keepHouse(state, s);
  }
  const s = own(state, type, p, inner);
  if (s === state) return s;
  return s.pc && !s.pc.retired ? checkAchievements(armband(keepHouse(state, s))) : s;
}
const lastOne = (s) => s.currentWeek >= getSeasonLength(s) && !nextMatch(s);

function own(state, type, p, inner) {
  const pc = state.pc;
  switch (type) {
    case PC.DRILL: {
      // Left to the coaches: it goes as well as his best one ever did, and not at all before he has played it
      const best = pc.drillBest?.[p.id];
      if (p.auto && best == null) return state;
      const s = doDrill(state, p.id, p.auto ? best : p.score, { auto: p.auto });
      return s === state ? s : countDrill(s);
    }
    case PC.ACTIVITY:
      return doActivity(state, p.id);
    case PC.SPEND:
      return pc.attrs[p.k] < attrCap(pc, p.k) ? { ...state, pc: raiseAttr(pc, p.k, p.times || 1) } : state;
    case PC.AUTO_SPEND:
      return { ...state, pc: p.keep == null ? autoSpend(pc) : { ...(p.keep ? autoSpend(pc) : pc), autoSpend: !!p.keep } };
    case PC.UNSPEND: {
      const n = undoSpend(pc, p.k || null);
      return n === pc ? state : { ...state, pc: n };
    }
    case PC.PERK:
      return { ...state, pc: pickPerk(pc, p.tier, p.id) };
    case PC.DEV:
      return devPc(state, p);
    case PC.WEAR:
      return { ...state, pc: wearPerk(pc, p.i, p.id || null) };
    case PC.BUY:
      return buy(state, p.id);
    case PC.SELL:
      return sell(state, p.id);
    case PC.HOME:
      return moveHome(state, p.id);
    case PC.BOOTS:
      return boots(state, p.id);
    case PC.SPONSOR:
      return answerSponsor(state, p.id, p.yes);
    case PC.AGENT:
      return changeAgent(state, p.id);
    case PC.REFUSE:
      return refuse(state, p.id);
    case PC.HAGGLE:
      return propose(state, p.id, p.terms);
    case PC.SIGN: {
      const o = (pc.offers || []).find((x) => x.id === p.id);
      if (!o || o.dead) return state;
      if (o.kind === "renew") {
        let s = setPc(closeContract(state), { contract: contractFrom(state, o), offers: [], cash: pc.cash + (o.signing || 0), manager: clamp(pc.manager + 3, 0, 100), mustSign: false, request: null, signedAt: state.currentSeason, deal: { s: state.currentSeason, w: state.currentWeek } });
        s = setPc(s, post(s.pc, s, o.name, `${pc.short} signs on until season ${s.pc.contract.until}.`, "good"));
        return s.pc.goals?.length ? s : settle(s);
      }
      return moveHero(state, { teamId: o.teamId, rows: p.rows, offer: o }, inner);
    }
    case PC.RETURN:
      return pc.returnTo ? back(state, p, inner) : state;
    case PC.REQUEST:
      // (refused in his first weeks, or a renewal before the last year: then no promise is broken either)
      return p.kind === "transfer" && pc.request !== "transfer" && !requestBlock(state, "transfer") ? promiseLeft(request(state, p.kind)) : request(state, p.kind || null);
    case PC.AIM:
      return setAim(state, p.club || null);
    case PC.CHALLENGE:
      return answerChallenge(state, !!p.yes);
    case PC.TREAT:
      return treat(state, p.what);
    case PC.EVENT:
      return answerEvent(state, p.i);
    case PC.PRESS:
      return answerPress(state, p);
    case PC.TALK: {
      // A word with the manager about today: ask for something, answer him, or take it back
      const match = (state.matches || []).find((m) => same(m.id, p.matchId));
      if (!match || match.played) return state;
      return p.kind ? askManager(state, match, p.kind) : p.back ? takeBack(state, match) : answerManager(state, match, !!p.yes);
    }
    case PC.NATION: {
      const tie = nationTie(state);
      if (!tie || p.result?.matchId !== tie.match.id) return state;
      return syncHonours(nationDone(afterMatch(state, p.hero, { comp: tie.title, nation: true, opponent: tie.opp }), p.hero, p.result));
    }
    case PC.NATION_SKIP: // let it play
      return nationTie(state) ? syncHonours(playNation(state)) : state;
    case PC.POSITION: {
      // A new position costs points: two for a neighbour, four for a real change
      const to = p.role;
      if (!ROLE_KIND[to] || to === pc.role || (to === "GK") !== (pc.role === "GK")) return state;
      const known = pc.secondary.includes(to), cost = known ? 0 : ROLE_KIND[to] === ROLE_KIND[pc.role] ? 2 : 4;
      if (pc.points < cost) return state;
      const arche = ARCHETYPE[pc.archetype].kinds.includes(ROLE_KIND[to]) ? pc.archetype : "allrounder";
      const moved = setPc(state, { role: to, secondary: [...new Set([...pc.secondary.filter((r) => r !== to), pc.role])].slice(-6), points: pc.points - cost, archetype: arche, goals: [] , ...(pc.goals?.length ? { goals: setGoals(setPc(state, { role: to })).pc.goals } : {}) });
      return { ...moved, pc: mended(moved.pc) }; // (the bonuses in his contract move with him)
    }
    case PC.NUMBER: {
      const n = Number(p.n), used = (myClub(state)?.players || []).some((x) => x.id !== pc.heroId && Number(x.jerseyNumber) === n);
      return n >= 1 && n <= 99 && !used ? setPc(state, { number: n }) : state;
    }
    case PC.LIFE:
      return lifeAct(state, p);
    case PC.LOOK:
      return withMe(setPc(state, { look: p.look }), () => ({ look: p.look }));
    case PC.SEEN:
      return setPc(state, Object.fromEntries((p.keys || []).map((k) => [k, k === "review" && pc.review ? { ...pc.review, seen: true } : null])));
    case PC.RETIRE:
      return retire(state, p);
    default:
      return state;
  }
}
/** The loan is over: back to the club that owns him (or free, if his deal ran out meanwhile). */
function back(state, p, inner) {
  const to = state.pc.returnTo;
  let s = same(to.teamId, state.playerTeam) ? setPc(state, { returnTo: null }) : moveHero(state, { teamId: to.teamId, rows: p.rows, back: true }, inner);
  if (s === state) return state;
  s = setPc(s, { returnTo: null });
  if ((s.pc.contract?.until || 0) < s.currentSeason) return freeAgentOffers(s);
  return settle(s);
}

// ── The end ──────────────────────────────────────────────────────────────────
export const canRetire = (state) => (myPlayer(state)?.age || 0) >= 33 || !!state.pc?.mustRetire;
/** How big he was: 0..100, and the words for it. */
export function legacyOf(state) {
  const t = careerTotals(state), pc = state.pc, gk = isKeeper(pc);
  const score = clamp(Math.min(18, t.apps / 30) + Math.min(24, (gk ? t.cleanSheets * 1.4 : t.goals + t.assists * 0.7) / 18) + Math.min(20, t.trophies * 1.6) + Math.min(14, (pc.golden || 0) * 5) + Math.min(10, t.caps / 9) + Math.min(8, (pc.nation?.won || 0) * 6) + Math.max(0, Math.min(6, (Math.max(t.ovr, ...(pc.seasons || []).map((s) => s.ovr)) - 78) * 0.5)), 1, 100);
  return { score: Math.round(score), title: score >= 80 ? "Immortal" : score >= 62 ? "Legend of the game" : score >= 45 ? "Great of his time" : score >= 28 ? "Fans' favourite" : score >= 14 ? "Honest pro" : "Nearly man", totals: t };
}
function retire(state, { path = "away" } = {}) {
  if ((PATHS.find((p) => p.id === path)?.need || 0) > state.pc.cash) return state;
  const pc = state.pc, club = myClub(state), leg = legacyOf(state), me = myPlayer(state);
  const { pc: _pc, ...totals } = leg.totals;
  const legend = { id: pc.heroId, name: pc.name, look: pc.look, nationality: pc.nationality, role: pc.role, club: club?.name, path, season: state.currentSeason, age: me?.age, score: leg.score, title: leg.title, totals, clubs: pc.clubs, seasons: pc.seasons, honours: honoursOf(state), golden: pc.golden || 0, nation: pc.nation };
  let s = { ...state, pcLegends: [legend, ...(state.pcLegends || [])].slice(0, 10) };
  if (path === "manager") return manager(s);
  return { ...s, pc: { ...pc, retired: legend, event: null, press: null } };
}
/** From the pitch to the dugout: the save goes on as a manager career at his last club. */
function manager(state) {
  const pc = state.pc, { pc: _gone, ...rest } = state, club = rest.teams.find((t) => t.id === rest.playerTeam);
  const { generateSeasonObjectives } = require("../utils/objectives");
  let s = {
    ...rest, managerTrust: 62, sacked: null, jobReview: null, retiredIds: [...(rest.retiredIds || []), pc.heroId], jobStarted: { season: rest.currentSeason, week: rest.currentWeek },
    teams: rest.teams.map((t) => (t.id === club.id ? { ...t, savedLineup: null, players: t.players.filter((p) => p.id !== pc.heroId) } : t)),
    mailbox: [{ id: `mail_newjob_pc_${Date.now()}`, subject: `From the pitch to the dugout`, body: `${pc.name}, player, is finished. ${pc.name}, manager of ${club.name}, starts today.\n\nThe board know you can play. They would like to find out about the rest. The squad, the transfers and the tactics are yours now.`, type: "welcome", read: false, week: rest.currentWeek, season: rest.currentSeason, timestamp: Date.now() }],
  };
  try {
    s = { ...s, seasonObjectives: generateSeasonObjectives(s) };
  } catch (e) {
    console.warn("Objectives after retirement failed:", e);
  }
  return s;
}
/** Already retired: he can still change his mind about what comes next. */
const afterlife = (state, p) => (p.path === "manager" ? manager(state) : state.pc?.retired ? { ...state, pc: { ...state.pc, retired: { ...state.pc.retired, path: p.path } } } : state);

export { heroDay, addXp, shiftTraits };
