/**
 * pcTalk.js — a word with the manager before a match of the club.
 *
 * He can ask to sit it out, to play only part of it, or to come off or on at
 * half-time; the manager says yes or no, with a reason. And the manager comes
 * to him when a match means little and a bigger one is close.
 *   pc.plan = { matchId, kind: rest | limited | first | second | null, by: "me" | "manager", yes, text }
 * One talk a match. What comes of it is in heroDay (pcMatch.js planned): who
 * starts, and the minute he goes off or comes on.
 */
import { clamp, form, myClub, myPlayer, roll } from "./pcCore";
import { heroDay, isBigMatch, opponentOf } from "./pcMatch";
import { getSeasonLength } from "../utils/weekFlow";
import { byMatchOrder } from "../utils/schedule";
import { isDerby } from "../utils/fans";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
const stamp = (s) => s.currentSeason * 100 + s.currentWeek;

/** What can be asked for, by where he stands today. */
const ASKS = {
  start: {
    rest: { label: "Sit this one out", text: "No minutes today, fresh legs for the next one", icon: "bed" },
    limited: { label: "Play limited minutes", text: "Start, and come off after about an hour", icon: "time" },
    first: { label: "Come off at half-time", text: "The first 45 minutes, then done", icon: "log-out" },
    second: { label: "Come on at half-time", text: "Start on the bench, play the second half", icon: "log-in" },
  },
  bench: {
    rest: { label: "Sit this one out", text: "No minutes today, fresh legs for the next one", icon: "bed" },
    limited: { label: "Only the last 20 minutes", text: "A short run at the end", icon: "time" },
    second: { label: "Come on at half-time", text: "Ask for the whole second half", icon: "log-in" },
  },
};

export const planFor = (state, match) => (match && state.pc?.plan && same(state.pc.plan.matchId, match.id) ? state.pc.plan : null);
/** His day as it would be without any talk. */
const plainDay = (state, match) => heroDay(planFor(state, match) ? setPc(state, { plan: null }) : state, match);

/** What he could ask for today: [{ id, label, text, icon }], empty once they've talked (or he isn't in the squad). */
export function asksFor(state, match) {
  if (!match || match.played || planFor(state, match)) return [];
  return Object.entries(ASKS[plainDay(state, match).slot] || {}).map(([id, a]) => ({ id, ...a }));
}

// ── What a match is worth ────────────────────────────────────────────────────
const best = (t) => { const l = [...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 11); return l.reduce((n, p) => n + (p.overall || 60), 0) / Math.max(1, l.length); };
/** Nothing left to win or lose in the league? */
function settled(state) {
  const left = getSeasonLength(state) - state.currentWeek, rows = [...(state.league || [])].sort((a, b) => b.points - a.points), i = rows.findIndex((r) => same(r.teamId, state.playerTeam));
  if (left > 4 || i < 0 || state.currentWeek < 10) return false;
  const me = rows[i].points || 0, most = (left + 1) * 3, up = rows[Math.min(3, rows.length - 1)]?.points || 0, down = rows[Math.max(0, rows.length - 4)]?.points || 0;
  return (i === 0 ? me - (rows[1]?.points || 0) > most : up - me > most) && me - down > most;
}
/** How much hangs on a match, 0 (a friendly) .. 10 (a final): the competition, the round, and how good they are beside us. */
export function weightOf(state, match) {
  const me = myClub(state), opp = opponentOf(state, match), round = String(match?.round || "");
  if (!me || !opp || match.isFriendly) return 0;
  const gap = best(me) - best(opp), derby = isDerby(me, opp) ? 3 : 0;
  if (match.isCup) return clamp((/semi/i.test(round) ? 8 : /quarter/i.test(round) ? 7 : /final/i.test(round) && !/1\/|round/i.test(round) ? 10 : /16|knock|play-?off/i.test(round) ? 6 : /round|first|second|third/i.test(round) ? 4 : 5.5) - clamp(gap, -4, 8) * 0.25 + derby, 1, 10);
  return clamp((settled(state) ? 1.5 : 4 - clamp(gap, -7, 7) * 0.45) + derby, 1, 8);
}
/** Why this one matters little, in the manager's words (or null). */
export function littleAtStake(state, match) {
  if (weightOf(state, match) > 3) return null;
  if (match.isFriendly) return "It's a friendly";
  if (match.isCup) return "It's an early round, and we should have enough without you";
  return settled(state) ? "There's nothing left in the table for us today" : `We should have enough for ${opponentOf(state, match).name} without you for ninety minutes`;
}
/** The bigger one that's close: { match, opp, when } among his next two, this week or the next (or null). */
export function biggerSoon(state, match) {
  const later = (state.matches || []).filter((m) => !m.played && m.id !== match.id && [m.homeTeam, m.awayTeam].some((t) => same(t, state.playerTeam)))
    .sort((a, b) => (a.week || 0) - (b.week || 0) || byMatchOrder(a, b)).filter((m) => (m.week || 0) > (match.week || 0) || byMatchOrder(match, m) < 0).slice(0, 2);
  const now = weightOf(state, match), m = later.find((x) => (x.week || 0) <= (match.week || 0) + 1 && weightOf(state, x) >= Math.max(4, now + 1.8));
  if (!m) return null;
  const opp = opponentOf(state, m);
  return { match: m, opp, when: m.week === match.week ? "later this week" : "next week", what: m.isCup ? `${opp?.name} in the ${m.competition || "cup"}` : opp?.name };
}

// ── The manager comes to him ─────────────────────────────────────────────────
/** What the manager has in mind for him today: { kind, label, title, text } or null. */
export function managerAsks(state, match) {
  if (!state.pc || !match || match.played || planFor(state, match)) return null;
  const me = myPlayer(state), day = plainDay(state, match);
  if (!me || day.slot !== "start" || (isBigMatch(state, match) && !littleAtStake(state, match))) return null;
  const why = littleAtStake(state, match), next = why && biggerSoon(state, match);
  if (!next) return null;
  const fit = me.fitness ?? 100, r = roll(match.id, state.pc.heroId, "asks");
  if (r > (fit < 75 ? 0.9 : 0.5)) return null;
  const kind = fit < 62 ? "rest" : ["limited", "first", "second", "limited"][Math.floor(roll(match.id, "kind") * 4)];
  const wish = { rest: "I want you in the stands today.", limited: "I'd take you off after an hour.", first: "Give me a good first half, and then your day is done.", second: "You start on the bench, and I bring you on at half-time." }[kind];
  return { kind, label: ASKS.start[kind].label, title: "The manager wants a word", text: `"${why}, and we have ${next.what} ${next.when}. I need you fresh for that one. ${wish}"`, next };
}

// ── What is said ─────────────────────────────────────────────────────────────
const recent = (state) => (state.pc.asked || []).filter((w) => stamp(state) - w < 4).length;
/** How the manager sees a wish of his: { yes, text }. Always the same for the same match and the same state of things. */
export function weigh(state, match, kind) {
  const pc = state.pc, me = myPlayer(state), day = plainDay(state, match), fit = me?.fitness ?? 100, trust = pc.manager ?? 50, big = isBigMatch(state, match) && !littleAtStake(state, match), little = !!littleAtStake(state, match), soon = biggerSoon(state, match), often = recent(state);
  const luck = (roll(match.id, pc.heroId, kind, "say") - 0.5) * 10;
  // From the bench, half-time is asking for more
  if (day.slot === "bench" && kind === "second") {
    const k = (trust - 55) * 0.6 + (day.gap || 0) * 2 + (form(pc) - 6.8) * 8 + (little ? 14 : 0) - (big ? 8 : 0) - often * 8 + luck;
    return k >= 0 ? { yes: true, text: "\"You want it? Then have it. Second half is yours. Show me.\"" } : { yes: false, text: trust < 50 ? "\"Show me in training first. You'll come on when I need you.\"" : "\"I like that you ask. Not today: be ready when I call.\"" };
  }
  const k = (trust - 50) * 0.5 + (82 - fit) * 1.1 + (little ? 18 : 0) + (soon ? 12 : 0) - (big ? 34 : 0) + { rest: -8, limited: 10, first: 4, second: 6 }[kind] + (day.slot === "bench" ? 14 : 0) - often * 15 + luck;
  if (k >= 0) return { yes: true, text: fit < 70 ? "\"I can see it in your legs. Agreed. Get yourself right.\"" : soon ? `"Fair enough. I want you fresh for ${soon.opp?.name} anyway."` : little ? "\"All right. We'll manage today.\"" : "\"You don't ask for much. All right, this once.\"" };
  return { yes: false, text: big ? "\"Today? No chance. This is the one you play for.\"" : often ? "\"Again? No. You're a footballer. Go and play football.\"" : trust < 45 ? "\"You haven't earned that yet. You play when I say so.\"" : "\"You look fine to me. I need you out there.\"" };
}
/** He asks. A no costs a little trust, and so does a day off nobody could see a reason for. */
export function askManager(state, match, kind) {
  if (!asksFor(state, match).some((a) => a.id === kind)) return state;
  const { yes, text } = weigh(state, match, kind), fit = myPlayer(state)?.fitness ?? 100, soft = yes && kind === "rest" && fit > 80 && !littleAtStake(state, match);
  return setPc(state, { plan: { matchId: match.id, kind: yes ? kind : null, by: "me", yes, text }, asked: [stamp(state), ...(state.pc.asked || [])].slice(0, 6), manager: clamp(state.pc.manager - (yes ? (soft ? 1 : 0) : 0.8), 0, 100) });
}
/** The manager asked: he agrees, or he wants to play it all. A manager who doesn't trust him yet has it his way. */
export function answerManager(state, match, yes) {
  const ask = managerAsks(state, match);
  if (!ask) return state;
  const lets = yes || state.pc.manager >= 45, plan = { matchId: match.id, by: "manager", kind: yes || !lets ? ask.kind : null, yes: true, text: yes ? "\"Good. That's how you win things in May.\"" : lets ? "\"All right, you play. But I'm watching those legs.\"" : "\"I wasn't asking.\"" };
  return setPc(state, { plan, manager: clamp(state.pc.manager + (yes ? 0.8 : lets ? 0 : -0.8), 0, 100) });
}
/** After all: what had been agreed at his own wish is off, and he plays as the manager had it. No second talk. */
export function takeBack(state, match) {
  const plan = planFor(state, match);
  return plan?.kind && plan.by === "me" ? setPc(state, { plan: { ...plan, kind: null, text: "\"Changed your mind? Good. Get your boots on.\"" } }) : state;
}
