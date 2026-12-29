/**
 * pcRivals.js — the rivals: one in his own dressing room (his place in the
 * side), one across the league (his place in the papers). New ones every
 * season; the old ones stay in `pc.rivalLog` with both players' numbers, the
 * matches between them and who came out ahead. A move ends both duels, and the
 * ones at the new club start from nothing: `rival.from` is where both stood then.
 *   rivals: [{ id, kind, name, teamName, since, from?: { s, w, done: [match ids], mine, theirs }, last }]
 *   rivalLog: [{ season, kind, id, name, teamId, team, color, logo, age, ovr,
 *                myOvr, mine, theirs, from?: week, h2h, win: true | false | null (never decided), why }]
 */
import { clamp, isKeeper, kindOf, myClub, myPlayer, overallOf, pcMail, post, seasonLine } from "./pcCore";
import { ROLE_KIND } from "./pcData";
import { gainXp } from "./pcLife";
import { hereLine, lineDiff } from "./pcSpells";
import { isDerby } from "../utils/fans";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);

/** One season in one number, for his position: what decides a rivalry. */
export function duelScore(line, kind) {
  if (kind === "GK") return line.cleanSheets * 3 + (line.rating ? (line.rating - 6) * 10 : 0) + line.apps * 0.2;
  if (kind === "CB" || kind === "FB" || kind === "CDM") return line.goals * 2.5 + line.assists * 2 + line.cleanSheets * 1.5 + (line.rating ? (line.rating - 6) * 12 : 0) + line.apps * 0.2;
  return line.goals * 3 + line.assists * 2 + (line.rating ? (line.rating - 6) * 8 : 0) + line.apps * 0.1;
}
const lineOfPlayer = (p, season) => {
  const s = p?.statistics?.[season] || {}, n = s.matchRatingCount || 0;
  return { apps: s.appearances || 0, goals: s.goals || 0, assists: s.assists || 0, cleanSheets: s.cleanSheets || 0, motm: s.motm || 0, saves: s.saves || 0, rating: n ? s.matchRating / n : 0, rated: n };
};
/** Did a match come after the duel began? (in its first week: not one of those already played then) */
const after = (m, from) => !from || (m.week || 0) > from.w || (m.week === from.w && !from.done?.includes(m.id));
/** Clean sheets of an outfield rival, whose own statistics don't count them: his club's, for the share of its matches he played. */
function shutOuts(state, teamId, apps, from) {
  let n = 0, zero = 0;
  for (const m of state.matches || []) {
    if (!m.played || m.isFriendly || !after(m, from)) continue;
    const home = same(m.homeTeam, teamId);
    if (!home && !same(m.awayTeam, teamId)) continue;
    n++;
    if ((home ? m.awayScore : m.homeScore) === 0) zero++;
  }
  return n ? Math.round(zero * Math.min(1, apps / n)) : 0;
}
/** This season's matches between the two of them (both clubs' results, and the goals each scored in them). */
export function headToHead(state, teamId, rivalId, from = null) {
  const me = String(state.pc.heroId), out = { w: 0, d: 0, l: 0, myG: 0, hisG: 0, games: [] };
  if (teamId == null || same(teamId, state.playerTeam)) return out;
  for (const m of state.matches || []) {
    if (!m.played || m.isFriendly || (m.season ?? state.currentSeason) !== state.currentSeason || !after(m, from)) continue;
    const home = same(m.homeTeam, state.playerTeam) && same(m.awayTeam, teamId);
    if (!home && !(same(m.awayTeam, state.playerTeam) && same(m.homeTeam, teamId))) continue;
    const us = home ? m.homeScore : m.awayScore, them = home ? m.awayScore : m.homeScore;
    out[us > them ? "w" : us < them ? "l" : "d"]++;
    for (const e of m.events || []) if (e.type === "goal" && !e.ownGoal) same(e.playerId, me) ? out.myG++ : same(e.playerId, rivalId) && out.hisG++;
    out.games.push({ w: m.week, us, them, home, comp: m.isCup ? m.competition || "Cup" : "League" });
  }
  return out;
}
/** Both rivals with their numbers since the duel began: { rival, player, team, mine, theirs, lead, h2h, since: the week, or null for the whole season } */
export function rivalTable(state) {
  const season = state.currentSeason, kind = kindOf(state.pc), all = seasonLine(state, season), here = hereLine(state);
  return (state.pc.rivals || []).map((r) => {
    // (a duel from before they had a start, at a club he joined during the season: his own side of it at least)
    const from = r.from?.s === season ? r.from : null, mine = from ? lineDiff(all, from.mine) : here;
    for (const t of state.teams || []) {
      const p = t.players?.find((x) => same(x.id, r.id));
      if (p) {
        const theirs = lineDiff(lineOfPlayer(p, season), from?.theirs);
        if (p.position !== "GK" && !theirs.cleanSheets) theirs.cleanSheets = shutOuts(state, t.id, theirs.apps, from);
        return { rival: r, player: p, team: t, mine, theirs, since: from?.w || null, score: duelScore(mine, kind), his: duelScore(theirs, kind), lead: Math.round((duelScore(mine, kind) - duelScore(theirs, kind)) * 10) / 10, h2h: headToHead(state, t.id, p.id, from) };
      }
    }
    return { rival: r, player: null, team: null, mine, theirs: null, since: from?.w || null, lead: 0, h2h: null };
  });
}

/** Duels from before they had a start, at a club he joined during the season: from the day he came, for both. */
export function mendRivals(state) {
  const pc = state.pc, c = pc.clubs?.[0], season = state.currentSeason;
  if (!c?.base || c.from !== season || !(pc.rivals || []).some((r) => !r.from)) return state;
  const before = (p) => {
    const t = { apps: 0, goals: 0, assists: 0, cleanSheets: 0, motm: 0, saves: 0, rating: 0, rated: 0 }, key = { goal: "goals", assist: "assists", clean_sheet: "cleanSheets", save: "saves", appearance: "apps", substitute_appearance: "apps" };
    (p?.statistics?.[season]?.matches || []).forEach((e) => {
      if ((e.week || 0) >= c.fromW) return;
      if (e.statType === "match_rating") (t.rating += e.rating || 0), t.rated++;
      else if (key[e.statType]) t[key[e.statType]]++;
    });
    return { ...t, rating: t.rated ? t.rating / t.rated : 0 };
  };
  const find = (id) => { for (const t of state.teams || []) { const p = t.players?.find((x) => same(x.id, id)); if (p) return p; } return null; };
  return setPc(state, { rivals: pc.rivals.map((r) => (r.from ? r : { ...r, from: { s: season, w: c.fromW, done: [], mine: c.base, theirs: before(find(r.id)) } })) });
}

// ── Who it is this season ────────────────────────────────────────────────────
const homeRole = (p) => ROLE_KIND[String(p?.originalPositions || "").split(",")[0].trim()] || null;
const met = (pc, kind, state, seasons) => new Set([...(pc.rivalLog || []).filter((r) => r.kind === kind && r.season >= state.currentSeason - seasons), ...(kind === "league" ? pc.pastRivals || [] : [])].map((r) => String(r.id)));
/** Alike: age, level and position count; a derby club's man is the better story. (lower = closer) */
function gapTo(state, p, team) {
  const me = myPlayer(state), pc = state.pc;
  return Math.abs((p.age || 25) - me.age) * 1.2 + Math.abs(p.overall - overallOf(pc) - 2) * 1.2 - (homeRole(p) === kindOf(pc) ? 3.5 : 0) - clamp(((p.potential || p.overall) - 78) * 0.2, 0, 2.5) - (team && isDerby(myClub(state), team) ? 4 : 0);
}
function pickClubMate(state) {
  const me = myPlayer(state), club = myClub(state), pc = state.pc, list = club.players.filter((p) => p.id !== me.id && p.position === me.position && !p.loanedOut).sort((a, b) => gapTo(state, a) - gapTo(state, b)), old = met(pc, "club", state, 3), last = met(pc, "club", state, 1);
  return list.find((p) => !old.has(String(p.id))) || list.find((p) => !last.has(String(p.id))) || list[0] || null;
}
function pickAcross(state) {
  const me = myPlayer(state), club = myClub(state), old = met(state.pc, "league", state, 99), last = met(state.pc, "league", state, 1);
  // (men with a place like his: regulars once he is one himself, somewhere further down the list before that)
  const place = club.players.filter((p) => p.id !== me.id && p.position === me.position && !p.loanedOut && p.overall > me.overall).length, deep = isKeeper(state.pc) ? clamp(place + 1, 1, 2) : clamp(place + 2, 4, 9);
  for (const skip of [old, last]) {
    let best = null;
    for (const t of state.teams || []) {
      if (t.guest || t.id === club.id) continue;
      const group = (t.players || []).filter((p) => p.position === me.position && !p.loanedOut).sort((a, b) => b.overall - a.overall).slice(0, deep);
      for (const [i, p] of group.entries()) {
        if (skip.has(String(p.id)) || p.injured > 10) continue;
        const gap = gapTo(state, p, t) + Math.max(0, i - 3) * 1.6; // (rather one who plays)
        if (!best || gap < best.gap) best = { p, t, gap };
      }
    }
    if (best) return best;
  }
  return null;
}
/** Keeps both places filled: at the start of a season, at a new club, or when one of them has gone. */
export function ensureRivals(state) {
  const me = myPlayer(state), club = myClub(state);
  if (!me || !club) return state;
  let s = state;
  const table = rivalTable(state), here = (r) => r.player && (r.rival.kind === "club") === (r.team.id === club.id);
  // One of them has left the league, or he has left the dressing room: that one is never settled
  table.filter((r) => !here(r)).forEach((r) => (s = log(s, r, null)));
  let list = table.filter(here).map((r) => ({ ...r.rival, name: r.player.name, teamName: r.team.name, last: { theirs: r.theirs, ovr: r.player.overall, age: r.player.age, teamId: r.team.id, color: r.team.teamColor || "", logo: r.team.teamLogoUrl || "" } }));
  const fresh = (p, t, kind) => {
    const mine = seasonLine(state), theirs = lineOfPlayer(p, state.currentSeason), ours = new Set([String(club.id), String(t.id)]);
    // (during a season: from today, for both of them)
    const from = mine.apps || theirs.apps ? { s: state.currentSeason, w: state.currentWeek, mine, theirs, done: (state.matches || []).filter((m) => m.played && m.week === state.currentWeek && (ours.has(String(m.homeTeam)) || ours.has(String(m.awayTeam)))).map((m) => m.id) } : null;
    return { id: p.id, kind, name: p.name, teamName: t.name, since: state.currentSeason, ...(from ? { from } : {}) };
  };
  if (!list.some((r) => r.kind === "club")) {
    const p = pickClubMate(s);
    if (p) list = [fresh(p, club, "club"), ...list];
  }
  if (!list.some((r) => r.kind === "league")) {
    const b = pickAcross(s);
    if (b) {
      list = [...list, fresh(b.p, b.t, "league")];
      const before = (s.pc.rivalLog || []).some((r) => r.kind === "league") || (s.pc.pastRivals || []).length > 0, derby = isDerby(club, b.t);
      s = setPc(s, post(s.pc, s, "Sports pages", before ? `Season ${s.currentSeason} has its duel: ${s.pc.short} against ${b.p.name} of ${b.t.name}.` : `${s.pc.short} or ${b.p.name}? ${b.t.name}'s ${b.p.age <= 21 ? "youngster" : "man"} is the one they'll compare him to.`, "rival"));
      s = pcMail(s, { id: `pc_rival_${s.currentSeason}_${b.p.id}`, subject: `This season's rival: ${b.p.name}`, body: `${b.p.name}, ${b.p.age}, ${b.t.name}, ${b.p.overall} overall. ${derby ? "From across town, too. " : ""}The papers have put your picture next to his.\n\n${!seasonLine(s).apps ? "" : "What either of you did before today doesn't count. "}Whoever has the better season wins it: goals, assists, clean sheets and ratings, weighed for your position. You'll find the running score under Career, Rivals, and every old rival with it.`, type: "general" });
    }
  }
  return setPc(s, { rivals: list.slice(0, 2) });
}

// ── What became of it ────────────────────────────────────────────────────────
/** Into the book, unless neither of them has kicked a ball yet. */
function log(state, r, win, why = "") {
  const kept = r.rival.last || {}, theirs = r.theirs || kept.theirs || null;
  if (!r.mine.apps && !theirs?.apps) return state;
  const row = {
    season: state.currentSeason, kind: r.rival.kind, id: r.rival.id, name: r.player?.name || r.rival.name, team: r.team?.name || r.rival.teamName, teamId: r.team?.id ?? kept.teamId ?? null, color: r.team?.teamColor || kept.color || "", logo: r.team?.teamLogoUrl || kept.logo || "",
    age: r.player?.age ?? kept.age, ovr: r.player?.overall ?? kept.ovr, myOvr: overallOf(state.pc), mine: r.mine, theirs, ...(r.since ? { from: r.since } : {}), h2h: r.h2h ? { ...r.h2h, games: r.h2h.games.slice(0, 6) } : null, win, ...(win == null ? { why: why || (r.rival.kind === "club" ? "One of you left the club" : "One of you left the league") } : {}),
  };
  return setPc(state, { rivalLog: [row, ...(state.pc.rivalLog || [])].slice(0, 60) });
}
/** Leaving a club during a season: both duels end undecided, and new ones start at the next one. */
export const leaveRivals = (state) => (seasonLine(state).apps ? rivalTable(state) : []).reduce((s, r) => log(s, r, null, "You changed clubs"), state);
/** The season's duels are settled, and the names make way for new ones. */
export function closeRivals(state) {
  let s = state, beaten = state.pc.rivalsBeaten || 0;
  const lines = [];
  for (const r of rivalTable(state)) {
    // (one of them was injured or on the bench all year: nobody won anything)
    const few = r.mine.apps < 5 ? "You hardly played" : (r.theirs?.apps || 0) < 5 ? "He hardly played" : "", open = !r.player || !!few, win = open ? null : r.lead >= 0;
    s = log(s, r, win, few);
    if (open) continue;
    lines.push({ name: r.player.name, kind: r.rival.kind, win, mine: r.mine, theirs: r.theirs });
    if (win) {
      s = gainXp(s, r.rival.kind === "league" ? 150 : 80).state;
      if (r.rival.kind === "league") {
        beaten++;
        s = setPc(s, post(s.pc, s, "Sports pages", `That settles season ${state.currentSeason}: ${s.pc.short} finishes ahead of ${r.player.name}.`, "good"));
      }
    } else if (r.rival.kind === "league") s = setPc(s, post(s.pc, s, "Sports pages", `${r.player.name} had the better season than ${s.pc.short}. The numbers don't argue.`, "bad"));
  }
  return { state: setPc(s, { rivals: [], rivalsBeaten: beaten }), lines };
}
/** Won, lost and never decided, over the whole career. */
export const rivalRecord = (pc) => (pc.rivalLog || []).reduce((a, r) => ({ ...a, [r.win == null ? "open" : r.win ? "won" : "lost"]: a[r.win == null ? "open" : r.win ? "won" : "lost"] + 1 }), { won: 0, lost: 0, open: 0 });
