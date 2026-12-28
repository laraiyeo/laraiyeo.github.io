/**
 * dynamics.js — the dressing room (FM-style dynamics).
 *
 *  • Squad status   every player has a status (Star Player … Prospect) from his
 *                   standing in the squad, and expects playing time to match.
 *  • Morale         moves every week with results, playing time, promises and
 *                   the dressing-room leaders, then drifts back to normal.
 *                   Morale feeds the match engine (±1–2 OVR at the extremes).
 *  • Hierarchy      team leaders / highly influential / influential players;
 *                   leaders' mood spreads to the rest of the squad.
 *  • Interactions   one-to-one talks (praise, criticise, promises) with
 *                   context-aware reactions.
 *  • Promises       playing time / strengthen the squad, with deadlines.
 *                   Kept promises lift morale, broken ones hit it hard.
 *  • Requests       players unhappy for weeks hand in a transfer request and go on
 *                   the market (sales.js requestListings) until morale is back.
 *  • Press          pre-match press conferences with consequences for squad
 *                   morale, board confidence and fan sentiment.
 */

import { buildingLevel } from "./groundBuilder";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const weekKey = (s) => `${s.currentSeason}-${s.currentWeek}`;
const absWeek = (season, week) => season * 100 + week;

export const STATUS = {
  star: { label: "Star Player", expect: 0.85, color: "#FFD23F" },
  key: { label: "Key Player", expect: 0.7, color: "#00E08A" },
  first: { label: "First Team", expect: 0.45, color: "#4DA3FF" },
  rotation: { label: "Rotation", expect: 0.25, color: "#A78BFA" },
  backup: { label: "Backup", expect: 0.08, color: "#8E9BB3" },
  prospect: { label: "Hot Prospect", expect: 0.12, color: "#F5B942" },
};

/** A player who has asked to leave stays if his morale gets back to this. */
export const REQUEST_SETTLED = 55;

/** Playing-time shortfall (expected share − actual share over 6 weeks) before a player minds. */
export const BENCH_GAP = 0.2;
/** Morale lost per week per unit of shortfall, by standing. */
export const BENCH_WEIGHT = { star: 8, key: 7, first: 6, rotation: 4, backup: 0, prospect: 2 };

export function defaultDynamics() {
  return { lastWeekKey: null, promises: [], talks: {}, apps: {}, unhappyWeeks: {}, requests: [], fanMood: 0, pressBoost: 0, pressDone: null, history: [] };
}

const dyn = (state) => ({ ...defaultDynamics(), ...(state.dynamics || {}) });

/** Status of every player in the user's squad: { [playerId]: statusKey } */
export function squadStatuses(team) {
  const ranked = [...(team?.players || [])].sort((a, b) => (b.overall || 0) - (a.overall || 0));
  const out = {};
  ranked.forEach((p, i) => {
    let k;
    if (i < 3 && p.overall >= (ranked[0]?.overall || 0) - 3) k = "star";
    else if (i < 11) k = "key";
    else if (i < 16) k = "first";
    else if (i < 22) k = "rotation";
    else k = "backup";
    if ((p.age || 30) <= 20 && (k === "rotation" || k === "backup")) k = "prospect";
    out[p.id] = k;
  });
  return out;
}

/** Dressing-room hierarchy: leaders by age, experience, ability and the armband. */
export function hierarchy(team) {
  const ps = team?.players || [];
  const influence = (p) =>
    (p.overall || 60) * 0.6 +
    Math.min(34, p.age || 24) * 1.4 +
    (team.captain === p.id ? 25 : 0) +
    ((p.statistics && Object.keys(p.statistics).length) || 1) * 2;
  const ranked = [...ps].sort((a, b) => influence(b) - influence(a));
  const tiers = { leaders: ranked.slice(0, 2), high: ranked.slice(2, 5), influential: ranked.slice(5, 9), others: ranked.slice(9) };
  const of = {};
  tiers.leaders.forEach((p) => (of[p.id] = "Team Leader"));
  tiers.high.forEach((p) => (of[p.id] = "Highly Influential"));
  tiers.influential.forEach((p) => (of[p.id] = "Influential"));
  return { ...tiers, of };
}

export function moraleLabel(m) {
  if (m >= 90) return { label: "Superb", color: "#00E08A" };
  if (m >= 75) return { label: "Very Good", color: "#22C55E" };
  if (m >= 60) return { label: "Good", color: "#9BD65B" };
  if (m >= 45) return { label: "Okay", color: "#F5B942" };
  if (m >= 30) return { label: "Poor", color: "#FF9F43" };
  return { label: "Abysmal", color: "#F0526B" };
}

export function teamMood(team) {
  const ps = team?.players || [];
  if (!ps.length) return 70;
  return Math.round(ps.reduce((s, p) => s + (p.morale ?? 75), 0) / ps.length);
}

/** Fan sentiment (-0.5..0.5) feeding gate demand alongside recent form. */
export const fanSentiment = (state) => clamp(state.dynamics?.fanMood || 0, -0.5, 0.5);

/** Did `pid` appear in match m (start or sub)? */
function appeared(m, teamId, pid) {
  if (m.forfeit != null) return false; // never kicked off
  const lu = m.lineups?.[teamId];
  if (lu) return (lu.starters || []).includes(pid) || (lu.subs || []).some((x) => (x?.playerId || x?.id || x) === pid);
  return (m.events || []).some((e) => e.playerId === pid && e.type === "match_rating");
}

function recentRatings(p, season, n = 3) {
  const log = (p.statistics?.[season]?.matches || []).filter((e) => e.statType === "match_rating" && e.rating);
  return log.slice(-n).map((e) => e.rating);
}

const mail = (state, id, subject, body, extra) => ({ id, subject, body, type: "dynamics", read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), ...(extra || {}) });

/**
 * Weekly dressing-room update for the manager's club. Runs once per week
 * (idempotent) right after the week advances.
 */
export function weeklyDynamics(state) {
  if (!state?.playerTeam) return state;
  const d = dyn(state);
  const key = weekKey(state);
  if (d.lastWeekKey === key) return state;
  const team = state.teams.find((t) => t.id === state.playerTeam);
  if (!team) return { ...state, dynamics: { ...d, lastWeekKey: key } };

  const doneWeek = state.currentWeek - 1;
  const myMatches = (state.matches || []).filter(
    (m) => m.played && m.week === doneWeek && (m.homeTeam === team.id || m.awayTeam === team.id),
  );
  const kickedOff = myMatches.filter((m) => m.forfeit == null); // nobody was left out of a forfeited match
  const status = squadStatuses(team);
  const hier = hierarchy(team);
  const apps = { ...d.apps };
  const unhappy = { ...d.unhappyWeeks };
  const mails = [];
  let fanMood = d.fanMood * 0.85;

  // Results this week
  let resultDelta = 0;
  for (const m of myMatches) {
    const home = m.homeTeam === team.id;
    const f = home ? m.homeScore : m.awayScore;
    const a = home ? m.awayScore : m.homeScore;
    const won = f > a || (f === a && m.shootout && (home ? m.shootout.home > m.shootout.away : m.shootout.away > m.shootout.home));
    const lost = f < a || (f === a && m.shootout && !won);
    const big = m.isFriendly ? 0.35 : m.isCup ? 1.3 : 1; // a friendly barely moves the mood
    resultDelta += (won ? 2 + Math.min(3, f - a) * 0.4 : lost ? -3.5 - Math.min(3, a - f) * 0.6 : 0) * big;
    fanMood += won ? 0.06 : lost ? -0.06 : 0;
  }

  // Promises
  const nowAbs = absWeek(state.currentSeason, state.currentWeek);
  const promises = d.promises.map((pr) => {
    if (pr.status !== "active") return pr;
    const p = team.players.find((x) => x.id === pr.playerId);
    if (!p) return { ...pr, status: "void" };
    if (pr.type === "playing_time") {
      const got = myMatches.filter((m) => appeared(m, team.id, p.id)).length;
      const progress = (pr.progress || 0) + got;
      if (progress >= pr.target) return { ...pr, progress, status: "kept" };
      if (nowAbs > pr.deadline) return { ...pr, progress, status: "broken" };
      return { ...pr, progress };
    }
    if (pr.type === "signing") {
      const signed = (state.transferHistory || []).some(
        (t) => t.toTeamId === team.id && absWeek(t.season || state.currentSeason, t.week || 0) >= pr.made,
      );
      if (signed) return { ...pr, status: "kept" };
      if (nowAbs > pr.deadline) return { ...pr, status: "broken" };
      return pr;
    }
    return pr;
  });
  const settled = promises.filter((pr, i) => pr.status !== d.promises[i]?.status && (pr.status === "kept" || pr.status === "broken"));

  const leaderMood = hier.leaders.length ? hier.leaders.reduce((s, p) => s + (p.morale ?? 75), 0) / hier.leaders.length : 75;
  const requests = new Set(d.requests);
  const lodge = buildingLevel(state.ground, "playersLodge");

  const players = team.players.map((p) => {
    let m = p.morale ?? 75;
    const st = status[p.id] || "rotation";
    const played = kickedOff.length ? kickedOff.some((x) => appeared(x, team.id, p.id)) : null;
    const hist = [...(apps[p.id] || [])];
    // A week out injured doesn't count as being left out
    if (played !== null && (played || !(p.injured > 0))) hist.push(played ? 1 : 0);
    while (hist.length > 6) hist.shift();
    apps[p.id] = hist;

    m += resultDelta * (played ? 1 : 0.6);
    if (played) m += 0.5;
    const share = hist.length ? hist.reduce((s, x) => s + x, 0) / hist.length : STATUS[st].expect;
    // Left out more than his standing deserves: the bigger the gap, the more it hurts
    const gap = STATUS[st].expect - share;
    const benched = hist.length >= 3 && gap > BENCH_GAP && !(p.injured > 0);
    if (benched) m -= gap * (BENCH_WEIGHT[st] || 0);
    // Leaders pull the dressing room with them; a player stewing on the bench
    // listens less, and his mood only slowly drifts back to normal while he's
    // still left out (it used to bounce back every week, so nobody stayed unhappy)
    m += (leaderMood - m) * (benched ? 0.03 : 0.06);
    m += (70 - m) * (benched ? 0.04 : 0.12);
    // A lodge of their own: nobody stews alone
    if (lodge && m < 70) m += lodge * 0.6;

    const pr = settled.find((x) => x.playerId === p.id);
    if (pr) m += pr.status === "kept" ? 10 : -18;

    m = clamp(Math.round(m), 5, 100);
    unhappy[p.id] = m < 35 ? (unhappy[p.id] || 0) + 1 : 0;
    if (unhappy[p.id] >= 3 && !requests.has(p.id) && st !== "backup") {
      requests.add(p.id);
      mails.push(mail(state, `mail_req_${p.id}_${key}`, `${p.name} hands in a transfer request`, `${p.name} is deeply unhappy (${moraleLabel(m).label} morale) and has asked to leave. He goes on the transfer list at a quick-sale price for five weeks.\n\nTalk to him in the Dressing Room and give him minutes: get his morale back to ${REQUEST_SETTLED} in time and he stays. If not, he is sold to the best offer when the five weeks are up. Unhappy players unsettle the rest of the squad.`, { playerId: p.id, link: { screen: "Dynamics", params: { playerId: p.id } } }));
    }
    if (requests.has(p.id) && m >= REQUEST_SETTLED) requests.delete(p.id);
    return m === p.morale ? p : { ...p, morale: m };
  });

  // Requests unsettle team-mates a little
  const unrest = [...requests].filter((id) => players.some((p) => p.id === id)).length;
  const finalPlayers = unrest ? players.map((p) => (requests.has(p.id) ? p : { ...p, morale: clamp((p.morale ?? 75) - unrest * 0.5, 5, 100) })) : players;

  settled.forEach((pr) => {
    const p = team.players.find((x) => x.id === pr.playerId);
    mails.push(
      mail(
        state,
        `mail_promise_${pr.id}_${pr.status}`,
        pr.status === "kept" ? `Promise kept — ${p?.name}` : `Broken promise — ${p?.name}`,
        pr.status === "kept"
          ? `${p?.name} appreciates that you kept your word (${pr.label}). His morale has improved.`
          : `${p?.name} feels let down: you promised to ${pr.label.toLowerCase()} and didn't deliver. His morale has dropped sharply and other players have noticed.`,
      ),
    );
  });

  const teams = state.teams.map((t) => (t.id === team.id ? { ...t, players: finalPlayers } : t));
  const mood = teamMood({ players: finalPlayers });
  const history = [...(d.history || []), { key, mood }].slice(-20);
  return {
    ...state,
    teams,
    mailbox: mails.length ? [...mails, ...(state.mailbox || [])].slice(0, 200) : state.mailbox,
    dynamics: { ...d, lastWeekKey: key, promises: promises.filter((p) => p.status === "active" || nowAbs - (p.closedAt || nowAbs) < 400).slice(-30).map((p) => (p.status !== "active" && !p.closedAt ? { ...p, closedAt: nowAbs } : p)), apps, unhappyWeeks: unhappy, requests: [...requests], fanMood: clamp(fanMood, -0.5, 0.5), pressBoost: 0, history },
  };
}

// ── One-to-one talks ─────────────────────────────────────────────────────────
export const TALKS = [
  { id: "praise", label: "Praise his form", icon: "thumbs-up" },
  { id: "criticise", label: "Criticise his form", icon: "thumbs-down" },
  { id: "playing_time", label: "Promise more playing time", icon: "time", promise: true },
  { id: "signing", label: "Promise to strengthen the squad", icon: "person-add", promise: true },
  { id: "reassure", label: "Reassure him about his future", icon: "heart" },
];

export function canTalk(state, playerId) {
  const last = dyn(state).talks[playerId];
  if (!last) return true;
  const [s, w] = last.split("-").map(Number);
  return absWeek(state.currentSeason, state.currentWeek) - absWeek(s, w) >= 2;
}

/** Personality is stable per player (seeded by id). */
export function personality(p) {
  let h = 7;
  for (const c of String(p.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const types = ["Model Professional", "Determined", "Ambitious", "Temperamental", "Laid-back", "Resilient"];
  return types[h % types.length];
}

/**
 * Apply a talk. Returns { state, reaction, delta }.
 */
export function playerTalk(state, playerId, talkId) {
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const p = team?.players.find((x) => x.id === playerId);
  if (!p) return { state, reaction: "", delta: 0 };
  const d = dyn(state);
  const pers = personality(p);
  const ratings = recentRatings(p, state.currentSeason);
  const avg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
  const status = squadStatuses(team)[p.id];
  let delta = 0;
  let reaction = "";
  let promise = null;
  const now = absWeek(state.currentSeason, state.currentWeek);
  const hasActive = (type) => d.promises.some((x) => x.playerId === p.id && x.type === type && x.status === "active");
  const brokenBefore = d.promises.filter((x) => x.playerId === p.id && x.status === "broken").length;

  switch (talkId) {
    case "praise":
      if (avg == null) [delta, reaction] = [2, "He's grateful, but says he hasn't played enough to deserve it yet."];
      else if (avg >= 7) [delta, reaction] = [7, `Delighted. "Thanks boss — I'm feeling sharp." (avg ${avg.toFixed(1)})`];
      else if (avg >= 6.5) [delta, reaction] = [3, "He nods. He knows he can do better, but appreciates the support."];
      else [delta, reaction] = [-3, "He looks confused — he knows he's been poor. The praise rings hollow."];
      break;
    case "criticise":
      if (avg != null && avg < 6.5) {
        if (pers === "Model Professional" || pers === "Determined" || pers === "Resilient") [delta, reaction] = [4, `He accepts it. "You're right. I'll work harder." (${pers})`];
        else [delta, reaction] = [-6, `He takes it badly and storms out. (${pers})`];
      } else [delta, reaction] = [-8, "He's furious — he thinks he's been playing well and doesn't understand the criticism."];
      break;
    case "playing_time":
      if (hasActive("playing_time")) [delta, reaction] = [-2, "\"You already promised me that. Show me.\""];
      else if (p.injured > 0) [delta, reaction] = [0, "He appreciates it, but he's injured — he'd rather focus on recovery first."];
      else {
        delta = brokenBefore ? 2 : 8;
        reaction = brokenBefore ? "He's sceptical — you've broken a promise to him before." : "He's pleased and promises to repay your faith.";
        promise = { type: "playing_time", label: "Give him 3 appearances in the next 5 weeks", target: 3, progress: 0, deadline: now + 5 };
      }
      break;
    case "signing":
      if (hasActive("signing")) [delta, reaction] = [-2, "\"We've talked about this already.\""];
      else if (status !== "star" && status !== "key") [delta, reaction] = [-1, "He shrugs — he's more worried about his own place than new signings."];
      else {
        delta = pers === "Ambitious" ? 9 : 5;
        reaction = `He's encouraged by the club's ambition.${pers === "Ambitious" ? " (Ambitious — this matters a lot to him)" : ""}`;
        promise = { type: "signing", label: "Sign a new player within 8 weeks", deadline: now + 8 };
      }
      break;
    case "reassure":
    default:
      if ((p.morale ?? 75) < 50) [delta, reaction] = [5, "It helps. He feels more valued at the club."];
      else [delta, reaction] = [1, "He's fine, thanks — but it's nice to be asked."];
      break;
  }

  const morale = clamp((p.morale ?? 75) + delta, 5, 100);
  const teams = state.teams.map((t) => (t.id === team.id ? { ...t, players: t.players.map((x) => (x.id === p.id ? { ...x, morale } : x)) } : t));
  const promises = promise
    ? [...d.promises, { id: `pr_${p.id}_${now}_${promise.type}`, playerId: p.id, playerName: p.name, made: now, status: "active", ...promise }]
    : d.promises;
  // Talked round: he takes his transfer request back there and then
  const stays = (d.requests || []).some((x) => String(x) === String(p.id)) && morale >= REQUEST_SETTLED;
  if (stays) reaction += " He's staying: the transfer request is withdrawn.";
  return {
    state: { ...state, teams, dynamics: { ...d, ...(stays ? { requests: d.requests.filter((x) => String(x) !== String(p.id)) } : {}), promises, talks: { ...d.talks, [p.id]: weekKey(state) } } },
    reaction,
    delta,
  };
}

// ── Press conferences ───────────────────────────────────────────────────────
const PRESS_BANK = [
  {
    id: "expect",
    q: (c) => `What do you expect from ${c.opp} on ${c.day}?`,
    a: [
      { t: "We respect them, but we're going there to win.", e: { morale: 2, board: 1, fans: 0.04, boost: 0.3 } },
      { t: "They're favourites. A point would be a good result.", e: { morale: -2, board: -1, fans: -0.04, boost: -0.2 }, ifUnderdog: { morale: 1, board: 1 } },
      { t: "I'm only thinking about my own team.", e: { morale: 1 } },
    ],
  },
  {
    id: "form",
    q: (c) => (c.formGood ? "Your side are in fine form. Can it continue?" : "Results have been poor. Is your job under pressure?"),
    a: [
      { t: (c) => (c.formGood ? "The lads deserve all the credit." : "I take full responsibility."), e: { morale: 3, board: 0 } },
      { t: (c) => (c.formGood ? "We haven't achieved anything yet." : "The players have to look at themselves."), e: { morale: -3, board: 1, boost: 0.2 } },
      { t: "No comment.", e: { board: -1, fans: -0.03 } },
    ],
  },
  {
    id: "star",
    q: (c) => `${c.star} has been linked with a big move. Will he stay?`,
    a: [
      { t: "He's not for sale. End of story.", e: { morale: 3, fans: 0.05 }, star: 6 },
      { t: "Every player has a price.", e: { morale: -2, board: 2, fans: -0.05 }, star: -8 },
      { t: "I don't talk about speculation.", e: {} },
    ],
  },
  {
    id: "fans",
    q: () => "What message do you have for the supporters?",
    a: [
      { t: "Get behind us — we need you loud on match day.", e: { fans: 0.08, boost: 0.2 } },
      { t: "Be patient. This is a long-term project.", e: { fans: -0.02, board: 2 } },
      { t: "Judge us at the end of the season.", e: { fans: -0.03 } },
    ],
  },
  {
    id: "ref",
    q: () => "Are you worried about the referee appointment for this one?",
    a: [
      { t: "Referees have a hard job. No complaints.", e: { board: 1 } },
      { t: "We've had some shocking decisions lately.", e: { morale: 2, board: -2, fans: 0.03 } },
      { t: "Ask me after the game.", e: {} },
    ],
  },
];

/** Whether a press conference is held before this match (≈ every third game). */
export function pressDue(state, match) {
  if (!match || match.played) return false;
  if (dyn(state).pressDone === match.id) return false;
  let h = 17;
  for (const c of String(match.id)) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return match.isCup ? h % 2 === 0 : h % 3 === 0;
}

export function buildPressConference(state, match) {
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const oppId = match.homeTeam === team.id ? match.awayTeam : match.homeTeam;
  const opp = state.teams.find((t) => t.id === oppId);
  const star = [...(team?.players || [])].sort((a, b) => b.overall - a.overall)[0];
  const last = (state.matches || []).filter((m) => m.played && (m.homeTeam === team.id || m.awayTeam === team.id)).sort((a, b) => b.week - a.week).slice(0, 3);
  let pts = 0;
  last.forEach((m) => {
    const f = m.homeTeam === team.id ? m.homeScore : m.awayScore;
    const a = m.homeTeam === team.id ? m.awayScore : m.homeScore;
    pts += f > a ? 3 : f === a ? 1 : 0;
  });
  const ctx = { opp: opp?.name || "them", day: match.isCup ? `${match.competition} ${match.round}` : "the weekend", formGood: pts >= 5, star: star?.name || "your captain", starId: star?.id };
  let h = 5;
  for (const c of String(match.id)) h = (h * 37 + c.charCodeAt(0)) >>> 0;
  const pool = PRESS_BANK.filter((q) => q.id !== "form" || last.length >= 2);
  const first = pool[h % pool.length];
  const second = pool.filter((q) => q !== first)[(h >>> 3) % (pool.length - 1)];
  return [first, second].map((q) => ({
    id: q.id,
    question: q.q(ctx),
    answers: q.a.map((a, i) => ({ i, text: typeof a.t === "function" ? a.t(ctx) : a.t })),
    _def: q,
    _ctx: ctx,
  }));
}

/**
 * Apply press answers. `answers` = [{ id, i }]. Returns the new state and a
 * short summary of what changed.
 */
export function applyPressConference(state, match, answers, underdog = false) {
  const qs = buildPressConference(state, match);
  const d = dyn(state);
  let morale = 0;
  let board = 0;
  let fans = 0;
  let boost = 0;
  let starDelta = 0;
  let starId = null;
  answers.forEach(({ id, i }) => {
    const q = qs.find((x) => x.id === id);
    const a = q?._def.a[i];
    if (!a) return;
    const e = { ...(a.e || {}), ...(underdog && a.ifUnderdog ? a.ifUnderdog : {}) };
    morale += e.morale || 0;
    board += e.board || 0;
    fans += e.fans || 0;
    boost += e.boost || 0;
    if (a.star) {
      starDelta += a.star;
      starId = q._ctx.starId;
    }
  });
  const teams = state.teams.map((t) =>
    t.id === state.playerTeam
      ? {
          ...t,
          players: t.players.map((p) => ({ ...p, morale: clamp((p.morale ?? 75) + morale + (p.id === starId ? starDelta : 0), 5, 100) })),
        }
      : t,
  );
  const parts = [];
  if (morale) parts.push(`Squad morale ${morale > 0 ? "+" : ""}${morale}`);
  if (board) parts.push(`Board confidence ${board > 0 ? "+" : ""}${board}`);
  if (fans) parts.push(`Fans ${fans > 0 ? "buoyed" : "unimpressed"}`);
  if (starDelta) parts.push(`${qs.find((q) => q.id === "star")?._ctx.star}: ${starDelta > 0 ? "happy" : "unsettled"}`);
  return {
    state: {
      ...state,
      teams,
      managerTrust: clamp((state.managerTrust ?? 65) + board, 0, 100),
      dynamics: { ...d, fanMood: clamp((d.fanMood || 0) + fans, -0.5, 0.5), pressBoost: clamp(boost, -0.6, 0.6), pressDone: match.id },
    },
    summary: parts.length ? parts.join(" · ") : "The media move on to other stories.",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Key staff leaving
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Some chairs matter to the fans and the dressing room. Letting a key person
 * go (releasing them, or hiring over them) costs a one-off hit to fan mood
 * and squad morale. `fans` / `squad` weight how much each side cares.
 */
export const KEY_STAFF_ROLES = {
  headCoach: { fans: 1, squad: 1, title: "head coach" },
  assistantManager: { fans: 0.8, squad: 1, title: "assistant manager" },
  youthCoach: { fans: 0.8, squad: 0.35, title: "head of youth" },
  physio: { fans: 0.45, squad: 0.8, title: "physio" },
  fitnessCoach: { fans: 0.3, squad: 0.7, title: "fitness coach" },
  goalkeepingCoach: { fans: 0.25, squad: 0.5, title: "goalkeeping coach" },
  attackCoach: { fans: 0.25, squad: 0.5, title: "attacking coach" },
  defenceCoach: { fans: 0.25, squad: 0.5, title: "defensive coach" },
  groundsman: { fans: 0.45, squad: 0.15, title: "groundsman" },
};
const FAN_HIT_SPREAD = { core: 1, ultras: 1, families: 0.6, casuals: 0.4, corporate: 0.25 };

/** Half stars from a 40–99 staff rating (same scale as clubSystems.halfStars). */
const staffHalfStars = (rating) => (!rating ? 0 : clamp(Math.round(((rating - 40) / 55) * 10) / 2, 0.5, 5));

/** Seasons at the club (staff who were here before you count one extra). */
export function staffTenure(state, m) {
  if (!m) return 0;
  const since = m.hiredSeason ?? state?.currentSeason ?? 1;
  return Math.max(0, (state?.currentSeason || 1) - since) + (m.inherited ? 1 : 0);
}

/**
 * Is this member of staff "key"? A key role (see KEY_STAFF_ROLES) held by
 * someone highly rated (3½★+), long-serving and decent (2+ seasons, 2½★+),
 * or a club servant (4+ seasons). Returns { stars, tenure, why } or null.
 */
export function keyStaffInfo(state, m, role = m?.role) {
  const r = KEY_STAFF_ROLES[role];
  if (!m || !r) return null;
  const stars = staffHalfStars(m.rating);
  const tenure = staffTenure(state, m);
  let why = null;
  if (stars >= 4) why = "one of the best in the business";
  else if (stars >= 3.5) why = "highly rated";
  if (tenure >= 4) why = why ? `${why} and a club servant` : "a club servant";
  else if (tenure >= 2 && stars >= 2.5) why = why ? `${why} and long-serving` : "long-serving";
  return why ? { stars, tenure, why } : null;
}

/**
 * One-off cost of losing key staff: { fans, morale, why, softened } where
 * fans is mood points off the core/ultras (less for other groups) and
 * morale is points off every player. A clearly better replacement softens
 * the blow. Returns null for staff who aren't key.
 */
export function staffDepartureImpact(state, m, role = m?.role, { replacement } = {}) {
  const info = keyStaffInfo(state, m, role);
  if (!info) return null;
  const r = KEY_STAFF_ROLES[role];
  const weight = Math.min(2, 0.6 + Math.max(0, info.stars - 2.5) * 0.35 + Math.min(info.tenure, 6) * 0.12);
  let soften = 1;
  let softened = null;
  if (replacement) {
    const ns = staffHalfStars(replacement.rating);
    if (ns >= info.stars + 1) (soften = 0.5), (softened = "upgrade");
    else if (ns >= info.stars) (soften = 0.8), (softened = "like-for-like");
  }
  const fans = Math.round(Math.min(8, 3 * weight * r.fans * soften) * 10) / 10;
  const morale = Math.round(Math.min(8, 3 * weight * r.squad * soften));
  return { ...info, fans, morale, softened, title: r.title };
}

/**
 * Apply a key departure to the state: fan moods and squad morale drop, the
 * fans' "why" list gets a line, and a mail explains it (mail pops up as a
 * toast). `how` is "released" or "replaced". Non-key staff: state unchanged.
 */
export function applyStaffDeparture(state, m, role = m?.role, { how = "released", replacement } = {}) {
  const imp = staffDepartureImpact(state, m, role, { replacement });
  if (!imp || (!imp.fans && !imp.morale)) return state;
  let s = state;
  const name = m.name || "They";
  if (imp.fans && s.fans?.segments) {
    const segments = { ...s.fans.segments };
    Object.entries(FAN_HIT_SPREAD).forEach(([k, w]) => {
      if (!segments[k]) return;
      segments[k] = { ...segments[k], mood: Math.round(clamp((segments[k].mood ?? 55) - imp.fans * w, 0, 100) * 10) / 10 };
    });
    const driver = { label: `${how === "replaced" ? "Replaced" : "Let go"} ${name} (${imp.title})`, delta: -imp.fans, season: s.currentSeason, week: s.currentWeek };
    s = { ...s, fans: { ...s.fans, segments, drivers: [driver, ...(s.fans.drivers || [])].slice(0, 14) } };
    if (s.dynamics) s = { ...s, dynamics: { ...s.dynamics, fanMood: clamp((s.dynamics.fanMood || 0) - imp.fans / 80, -0.5, 0.5) } };
  }
  if (imp.morale) {
    s = {
      ...s,
      teams: (s.teams || []).map((t) =>
        t.id === s.playerTeam ? { ...t, players: (t.players || []).map((p) => ({ ...p, morale: clamp((p.morale ?? 75) - imp.morale, 5, 100) })) } : t,
      ),
    };
  }
  const seasons = imp.tenure ? ` after ${imp.tenure} season${imp.tenure === 1 ? "" : "s"}` : "";
  const what = how === "replaced" ? `Bringing in ${replacement?.name || "someone new"} over ${name}` : `Letting ${name} go`;
  const soft = imp.softened === "upgrade" ? " It would have been worse, but most accept the new appointment is a step up." : imp.softened === "like-for-like" ? " People can see the new appointment is no worse, which helps a little." : "";
  const effects = [imp.fans ? `fan mood −${imp.fans}` : null, imp.morale ? `squad morale −${imp.morale}` : null].filter(Boolean).join(", ");
  const body = `${what}${seasons} hasn't gone down well. ${name} was ${imp.why}, and the ${imp.title} matters to ${KEY_STAFF_ROLES[role].fans >= KEY_STAFF_ROLES[role].squad ? "the supporters" : "the players"}.${soft}\n\nEffect: ${effects}.`;
  const subject = `${how === "replaced" ? "Replacing" : "Releasing"} ${name} upsets ${imp.fans >= 1 && imp.morale ? "fans and players" : imp.morale ? "the players" : "the fans"}`;
  const note = { ...mail(s, `mail_keystaff_${role}_${s.currentSeason}_${s.currentWeek}_${Date.now() % 1e6}`, subject, body, "staff"), link: { screen: "Office", params: { tab: "Staff" } } };
  return { ...s, mailbox: [note, ...(s.mailbox || [])].slice(0, 200) };
}
