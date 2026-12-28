/**
 * pcPeople.js — the people around him: the supporters and the press beside
 * the manager and the dressing room, challenges from rivals, knocks and
 * treatment, and what sponsors want to see. Every function: state → state.
 */
import { clamp, count, form, isKeeper, kindOf, money, myClub, myPlayer, pcMail, post, roll, seasonLine } from "./pcCore";
import { applyFx, gainXp, withMe } from "./pcLife";
import { rivalTable } from "./pcRivals";
import { crowdOf, mediaOf, sharpOf } from "./pcGrowth";
import { diff } from "../utils/difficulty";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const wk = (s) => `${s.currentSeason}:${s.currentWeek}`;
const stamp = (s) => s.currentSeason * 100 + s.currentWeek;

// ── Relationships ────────────────────────────────────────────────────────────
const LEVEL = [[85, "Adored"], [68, "Strong"], [52, "Good"], [38, "Uneasy"], [20, "Strained"], [0, "Broken"]];
export const levelWord = (v) => LEVEL.find(([n]) => v >= n)[1];
/** The cards: { id, icon, name, value, does, wants, act } */
export function relations(state) {
  const pc = state.pc, club = myClub(state), me = myPlayer(state), a = (v, hi, mid, lo) => (v >= 68 ? hi : v < 38 ? lo : mid), c = crowdOf(pc), p = mediaOf(pc);
  const goal = (pc.goals || []).find((g) => g.main), first = (pc.log || []).find((l) => l.played);
  return [
    { id: "manager", icon: "person", name: "The manager", value: pc.manager, does: a(pc.manager, "Picks you even on an off day", "Picks you on merit", "Looks for reasons to leave you out"), wants: goal ? goal.text : "Good training and good ratings", act: "manager" },
    { id: "team", icon: "people", name: "The dressing room", value: pc.team, does: a(pc.team, "Team-mates look for you first and play above themselves", "They play their game", "Fewer passes come your way"), wants: "Assists, team dinners and a kind word", act: "dinner" },
    { id: "crowd", icon: "megaphone", name: "The supporters", value: c, does: a(c, "They sing your name: you're sharper at home", "They're waiting to be convinced", "They whistle: home games are harder"), wants: first && first.rating < 6.3 ? "A reaction after the last match" : "Goals, effort, and no talk of leaving", act: "camp" },
    { id: "media", icon: "newspaper", name: "The press", value: p, does: a(p, "Good headlines: followers and sponsors grow faster", "Fair coverage", "Every bad game is a story: followers grow slower"), wants: "Something to write about, and an answer now and then", act: "stream" },
    pc.mentor ? { id: "mentor", icon: "school", name: pc.mentor.name, value: 80, does: "Your mentor: extra XP from an afternoon together", wants: "That you listen", act: "mentor" } : null,
    pc.captain ? { id: "captain", icon: "ribbon", name: `Captain of ${club?.name}`, value: 100, does: "You're picked sooner and the team follows you", wants: `${me?.age >= 30 ? "Bring the next ones through" : "Lead when it gets difficult"}`, act: null } : null,
  ].filter(Boolean);
}
/** What a match does to them. */
export function peopleAfter(state, h, { nation = false } = {}) {
  const pc = state.pc, st = h.stats;
  if (!h.played) return state;
  const crowd = nation ? 0 : (h.rating - 6.7) * 1.7 + st.goals * 1.3 + st.saves * 0.25 + (h.big && h.won ? 1.5 : 0) - (st.red ? 5 : 0), media = (h.rating - 6.8) * 1.6 + st.goals * 0.8 + (h.motm ? 1.5 : 0) - (st.red ? 2 : 0);
  const soft = (v, d) => clamp(v + d * (d > 0 ? clamp((104 - v) / 50, 0.15, 1.1) : 1), 0, 100);
  return setPc(state, { crowd: soft(crowdOf(pc), clamp(crowd, -6, 6)), media: soft(mediaOf(pc), clamp(media, -5, 5)) });
}
// ── Challenges ───────────────────────────────────────────────────────────────
const GK = (k) => k === "GK", DEF = (k) => ["CB", "FB", "CDM"].includes(k);
const KINDS = [
  { id: "goals", for: (k) => !GK(k) && !DEF(k), line: (n, w) => `Score more goals than ${n} over your next ${w} matches`, of: (l) => l.goals, say: "\"Goals. That's all anyone remembers. Let's count.\"" },
  { id: "both", for: (k) => !GK(k), line: (n, w) => `More goals and assists together than ${n} over ${w} matches`, of: (l) => l.goals + l.assists, say: "\"Put your numbers next to mine at the end of the month.\"" },
  { id: "rating", for: () => true, line: (n, w) => `A better average rating than ${n} over ${w} matches`, of: null, say: "\"I don't see it. Good player. Not my level.\"" },
  { id: "clean", for: (k) => GK(k) || DEF(k), line: (n, w) => `More clean sheets than ${n} over ${w} matches`, of: (l) => l.cleanSheets, say: "\"Ask me who's harder to score against.\"" },
];
const kindById = (id) => KINDS.find((x) => x.id === id);
const bare = (l) => ({ apps: l.apps, goals: l.goals, assists: l.assists, cleanSheets: l.cleanSheets, sum: l.rating * l.apps });
const since = (l, b) => ({ apps: l.apps - b.apps, goals: l.goals - b.goals, assists: l.assists - b.assists, cleanSheets: l.cleanSheets - b.cleanSheets, rating: l.apps > b.apps ? (l.rating * l.apps - b.sum) / (l.apps - b.apps) : 0 });
/** The running challenge: { ch, mine, theirs, left, lead, text, a, b } or null. */
export function challengeState(state) {
  const ch = state.pc?.challenge;
  if (!ch) return null;
  const r = rivalTable(state).find((x) => x.player && String(x.player.id) === String(ch.rivalId)), k = kindById(ch.kind);
  if (!r || !k) return null;
  const mine = ch.on ? since(r.mine, ch.mine) : { apps: 0, goals: 0, assists: 0, cleanSheets: 0, rating: 0 }, theirs = ch.on ? since(r.theirs, ch.theirs) : mine, val = (l) => (k.of ? k.of(l) : Math.round((l.rating || 0) * 100) / 100), a = val(mine), b = val(theirs);
  return { ch, mine, theirs, a, b, lead: a - b, left: Math.max(0, ch.matches - mine.apps), text: k.line(ch.name, ch.matches), rating: !k.of };
}
/** The season is over: whatever is running is counted now, while the numbers are there. */
export const challengeEnd = (state) => {
  const c = state.pc.challenge?.on ? challengeState(state) : null;
  return c ? settleChallenge(state, c) : setPc(state, { challenge: null });
};
/** Now and then a rival says something; and a running challenge is settled. */
export function challengeWeek(state) {
  let s = state;
  const pc = s.pc, ch = pc.challenge, key = `${wk(s)}|${pc.heroId}|ch`;
  if (ch?.on) {
    const c = challengeState(s);
    if (!c) return setPc(s, { challenge: null });
    // (over once he has played them all, or the weeks have run out)
    if (c.left > 0 && stamp(s) < ch.until) return s;
    return settleChallenge(s, c);
  }
  if (ch) return stamp(s) >= ch.until ? setPc(s, { challenge: null }) : s; // (never answered)
  if ((pc.lastChallenge || 0) + 6 > stamp(s) || s.currentWeek < 5 || (myPlayer(s)?.injured || 0) > 0 || roll(key) > 0.22) return s;
  const list = rivalTable(s).filter((r) => r.player && r.theirs && !(r.player.injured > 2)), r = list[Math.floor(roll(key, "who") * list.length)];
  if (!r) return s;
  const ks = KINDS.filter((k) => k.for(kindOf(pc))), k = ks[Math.floor(roll(key, "k") * ks.length)], matches = 4 + Math.floor(roll(key, "n") * 3);
  s = setPc(s, { challenge: { kind: k.id, rivalId: r.player.id, name: r.player.name, team: r.team.name, club: r.rival.kind === "club", say: k.say, matches, until: stamp(s) + 3, on: false }, lastChallenge: stamp(s) });
  return setPc(s, post(s.pc, s, r.player.name, k.say.replace(/"/g, ""), "rival"));
}
export function answerChallenge(state, yes) {
  const ch = state.pc.challenge;
  if (!ch || ch.on) return state;
  const r = rivalTable(state).find((x) => x.player && String(x.player.id) === String(ch.rivalId));
  if (!yes || !r) {
    const f = applyFx(setPc(state, { challenge: null }), { pro: 1, media: -2 });
    return setPc(f.state, post(f.state.pc, f.state, state.pc.short, "I do my talking on the pitch.", "info"));
  }
  const s = applyFx(setPc(state, { challenge: { ...ch, on: true, mine: bare(r.mine), theirs: bare(r.theirs), until: stamp(state) + ch.matches + 5 } }), { showman: 2, media: 3 }).state;
  return setPc(s, post(s.pc, s, s.pc.short, `${ch.name}: see you in ${ch.matches} matches.`, "rival"));
}
function settleChallenge(state, c) {
  const { ch } = c, win = c.lead > 0.004, draw = !win && Math.abs(c.lead) <= 0.004, enough = c.mine.apps >= Math.min(3, ch.matches);
  let s = setPc(state, { challenge: null, challenges: { ...(state.pc.challenges || {}), [win ? "won" : draw ? "drawn" : "lost"]: ((state.pc.challenges || {})[win ? "won" : draw ? "drawn" : "lost"] || 0) + 1 } });
  if (!enough) return setPc(setPc(state, { challenge: null }), post(state.pc, state, "Sports pages", `${state.pc.short} against ${ch.name} ends without a winner: too few matches.`, "info"));
  const f = applyFx(s, win ? { xp: 130, fans: 0.05, mood: 6, media: 5, crowd: 4, showman: 2 } : draw ? { xp: 60, fans: 0.02, heart: 1 } : { mood: -5, media: -4, pro: 2 });
  s = f.state;
  const nums = c.rating ? `${c.a.toFixed(2)} to ${c.b.toFixed(2)}` : `${c.a} to ${c.b}`;
  s = setPc(s, post(s.pc, s, "Sports pages", win ? `${s.pc.short} wins the argument with ${ch.name}, ${nums}.` : draw ? `Nothing between ${s.pc.short} and ${ch.name}: ${nums}.` : `${ch.name} has the last word: ${nums}.`, win ? "good" : draw ? "info" : "bad"));
  return setPc(s, { report: { kind: "event", title: win ? "Challenge won" : draw ? "All square" : "Challenge lost", icon: win ? "trophy" : "git-compare", text: `${c.text}: ${nums}.`, lines: f.lines, bad: !win && !draw, n: (state.pc.report?.n || 0) + 1 } });
}

// ── Injuries ─────────────────────────────────────────────────────────────────
export const clinicCost = (state) => Math.max(1500, Math.round(((state.pc.contract?.wage || 1000) * 1.2) / 500) * 500);
/** What can be done about it: { out, clinic, play } — null when he's fit. */
export function injuryOptions(state) {
  const me = myPlayer(state), pc = state.pc;
  if (!(me?.injured > 0)) return null;
  return { out: me.injured, type: me.injuryType || "Injury", clinic: pc.treated === `${state.currentSeason}:${me.injuryType}` ? "Already been" : me.injured < 2 ? "Not worth the trip" : pc.cash < clinicCost(state) ? `Costs ${money(clinicCost(state))}` : null, play: me.injured > 2 ? "Too early" : null };
}
export function treat(state, what) {
  const o = injuryOptions(state), me = myPlayer(state), pc = state.pc;
  if (!o || !me) return state;
  const report = (s, title, text, lines, bad) => setPc(s, { report: { kind: "event", title, icon: "medkit", text, lines, bad, n: (pc.report?.n || 0) + 1 } });
  if (what === "clinic" && !o.clinic) {
    const cost = clinicCost(state), off = Math.max(1, Math.round(me.injured * 0.35));
    const s = withMe(setPc(state, { cash: pc.cash - cost, treated: `${state.currentSeason}:${me.injuryType}` }), (p) => ({ injured: Math.max(1, p.injured - off) }));
    return report(s, "The specialist", "Two days, eleven machines and one very calm doctor.", [{ label: "Back sooner by", value: `${off} match${off === 1 ? "" : "es"}`, good: true }, { label: "Money", value: `-${money(cost)}`, good: false }]);
  }
  if (what === "play" && !o.play) {
    // Back too soon: he plays with it, slower, and it can go again
    const s = withMe(setPc(state, { knock: { weeks: 4, type: o.type }, manager: clamp(pc.manager + 2, 0, 100), crowd: clamp(crowdOf(pc) + 3, 0, 100), flags: { ...pc.flags, hero: true } }), () => ({ injured: 0 }));
    return report(s, "Strapped up", "The physio shakes a head and reaches for the tape. You're available.", [{ label: "On the day", value: "-2 for four weeks", good: false }, { label: "Injury risk", value: "three times higher", good: false }, { label: "Manager", value: "+2", good: true }], true);
  }
  return state;
}
export function knockWeek(state, minutes) {
  const k = state.pc.knock;
  if (!k) return state;
  const weeks = k.weeks - (minutes > 60 ? 0.5 : 1);
  return setPc(state, { knock: weeks > 0 ? { ...k, weeks: Math.ceil(weeks * 2) / 2 } : null });
}
/** Straight after a match: a kick that doesn't keep him out, but he feels it. */
export function knockAfter(state, h) {
  if (h.hurt || state.pc.knock || !h.played || h.minutes < 45 || roll(h.matchId, state.pc.heroId, "knock") > 0.035 + (h.energy < 45 ? 0.05 : 0)) return state;
  const s = setPc(state, { knock: { weeks: 2, type: "Bruised ankle" } });
  return setPc(s, post(s.pc, s, "Club physio", `A knock for ${s.pc.short}. Nothing broken: fit to play, not at his best for a couple of weeks.`, "info"));
}
export const hurtRisk = (pc) => (pc?.knock ? (pc.knock.weeks > 2 ? 3 : 1.8) : 1) * (sharpOf(pc) < 35 ? 1.35 : 1);

// ── What a sponsor wants to see ──────────────────────────────────────────────
const WANTS = [
  { id: "involved", ok: (pc) => !isKeeper(pc) && !DEF(kindOf(pc)), n: (w) => Math.max(3, Math.round(w * 0.22)), text: (n) => `${n} goals and assists`, of: (t) => t.goals + t.assists },
  { id: "clean", ok: (pc) => isKeeper(pc) || DEF(kindOf(pc)), n: (w) => Math.max(2, Math.round(w * 0.16)), text: (n) => `${n} clean sheets`, of: (t) => t.cleanSheets },
  { id: "apps", ok: () => true, n: (w) => Math.max(5, Math.round(w * 0.5)), text: (n) => `${n} appearances`, of: (t) => t.apps },
  { id: "fans", ok: () => true, n: (w, pc) => Math.round((pc.followers * 1.25) / 100) * 100, text: (n) => `${count(n)} followers`, of: (t) => t.followers },
];
/** A bonus target for a new deal: { id, n, from, pay } */
export function sponsorWant(state, sp, totals) {
  const list = WANTS.filter((w) => w.ok(state.pc)), w = list[Math.floor(roll(sp.id, wk(state), "want") * list.length)], n = w.n(Math.min(sp.weeks, 38), state.pc);
  return { id: w.id, n, from: w.id === "fans" ? 0 : w.of(totals), pay: Math.round((sp.pay * 9) / 100) * 100 };
}
export function wantState(sp, totals) {
  const w = sp?.want && WANTS.find((x) => x.id === sp.want.id);
  if (!w) return null;
  const v = Math.max(0, w.of(totals) - sp.want.from);
  return { text: w.text(sp.want.n), v, n: sp.want.n, share: clamp(v / sp.want.n, 0, 1), done: v >= sp.want.n, pay: sp.want.pay, paid: !!sp.want.paid };
}
export function wantsWeek(state, totals) {
  let s = state;
  const list = (s.pc.sponsors || []).map((sp) => {
    const w = wantState(sp, totals);
    if (!w || w.paid || !w.done) return sp;
    const pay = Math.round(w.pay * diff(state, "income"));
    s = setPc(s, { cash: s.pc.cash + pay, earned: (s.pc.earned || 0) + pay });
    s = setPc(s, post(s.pc, s, sp.name, `${w.text}: ${s.pc.short} delivers, and so do we. Bonus paid.`, "good"));
    s = pcMail(s, { id: `pc_want_${sp.id}_${wk(state)}`, subject: `${sp.name}: bonus paid`, body: `${w.text}. That was the target in your deal, and you've made it. ${money(pay)} is on its way.`, type: "sponsor" });
    return { ...sp, want: { ...sp.want, paid: true } };
  });
  return setPc(s, { sponsors: list });
}

// ── The mid-season talk ──────────────────────────────────────────────────────
/** Halfway: where he stands, and whether people now think more (or less) of him. */
export function midSeason(state, half) {
  const pc = state.pc, me = myPlayer(state);
  if (!me || pc.talk === state.currentSeason || state.currentWeek < half || pc.loan?.fresh) return state;
  const l = seasonLine(state), f = form(pc);
  let s = setPc(state, { talk: state.currentSeason }), line = "Keep going.";
  if (l.apps >= 8 && l.rating >= 7.25 && me.age <= 25 && pc.ceiling < 97) (s = setPc(s, { ceiling: pc.ceiling + 1 })), (line = "The scouts have raised what they think you can become.");
  else if (l.apps >= 8 && l.rating < 6.35 && me.age <= 25 && pc.ceiling > 74) (s = setPc(s, { ceiling: pc.ceiling - 1 })), (line = "Some people here have stopped talking about your potential. Change their minds.");
  else if (l.apps < 5) line = "You need minutes. If they don't come here, think about a loan in the winter window.";
  const goals = (pc.goals || []).filter((g) => g.main).map((g) => g.text).join("; ");
  return pcMail(s, { id: `pc_mid_${state.currentSeason}`, subject: "Halfway: a talk with the manager", body: `${l.apps} matches, ${isKeeper(pc) ? `${l.cleanSheets} clean sheets` : `${l.goals} goals, ${l.assists} assists`}${l.rating ? `, an average of ${l.rating.toFixed(2)}` : ""}. Form ${f.toFixed(1)}.\n\n${line}${goals ? `\n\nStill expected of you: ${goals}.` : ""}`, type: "general" });
}
