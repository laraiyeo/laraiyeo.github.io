/**
 * pcNation.js — his country: call-ups in the season's international breaks,
 * and a summer tournament played round by round when the nation is there and
 * he is in the squad (the other matches and the honours come from the same
 * play-out every career uses: tournaments.js openEdition / playEditionRound).
 */
import { NATIONS, NATION_BY_NAME, TOURNAMENTS, nationId } from "../data/tournamentData";
import { closeEdition, groupTables, nationSides, openEdition, playEditionRound, summerYear, tournamentName, tournamentsForYear } from "../utils/tournaments";
import { getSeasonLength } from "../utils/weekFlow";
import { addFans, clamp, form, myPlayer, overallOf, pcMail, post, roll } from "./pcCore";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const setNation = (state, patch) => setPc(state, { nation: { ...state.pc.nation, ...patch } });
export const nationOf = (pc) => NATION_BY_NAME[pc?.nationality] || null;

/** Where he stands with the national coach: { nation, need, gap, called, starter } */
export function nationStanding(state) {
  const pc = state.pc, n = nationOf(pc), me = myPlayer(state);
  if (!n || !me) return { nation: null, called: false };
  const need = Math.round(n.level - 5), have = overallOf(pc) + clamp((form(pc) - 6.8) * 2.5, -3, 3) + Math.min(2, (pc.nation?.caps || 0) / 20);
  return { nation: n, need, have, gap: have - need, called: have >= need && !(me.injured > 0), starter: have >= need + 3.5 };
}

const BREAKS = [0.13, 0.26, 0.37, 0.76];
/** The weeks the leagues stop for internationals. */
export const breakWeeks = (state) => BREAKS.map((b) => Math.max(2, Math.round(getSeasonLength(state) * b)));

/** On a break week: called up or not. */
export function callUps(state) {
  const pc = state.pc, wk = state.currentWeek, key = `${state.currentSeason}:${wk}`;
  if (!breakWeeks(state).includes(wk) || pc.nation?.lastBreak === key) return state;
  const st = nationStanding(state);
  let s = setNation(state, { lastBreak: key });
  if (!st.nation) return s;
  if (!st.called) {
    if (pc.nation?.called) s = setPc(setNation(s, { called: false }), post(s.pc, s, "National team", `${pc.short} is not in the ${st.nation.name} squad this time.`, "bad"));
    return s;
  }
  const same = NATIONS.filter((x) => x.name !== st.nation.name && Math.abs(x.level - st.nation.level) < 9 && (roll(key, x.name, "f") < 0.35 || x.confed === st.nation.confed));
  const opp = same[Math.floor(roll(key, pc.heroId, "opp") * same.length)] || NATIONS.find((x) => x.name !== st.nation.name);
  const first = !pc.nation?.caps && !pc.nation?.called, qualifier = opp.confed === st.nation.confed && roll(key, "q") < 0.7;
  s = setNation(s, { called: true, match: { opp: opp.name, home: roll(key, "home") < 0.5, comp: qualifier ? "Qualifier" : "International friendly", season: state.currentSeason, week: wk } });
  s = setPc(s, post(s.pc, s, "National team", first ? `First call-up! ${pc.short} is in the ${st.nation.name} squad to face ${opp.name}.` : `${pc.short} is in the ${st.nation.name} squad to face ${opp.name}.`, "good"));
  return pcMail(s, { id: `pc_call_${key}`, subject: first ? `${st.nation.name} want you` : `${st.nation.name} call-up`, body: `The national coach has named you in the squad for the ${qualifier ? "qualifier" : "friendly"} against ${opp.name}.${first ? "\n\nYour family have been on the phone since seven. All of them." : ""}`, type: "cup" });
}

/** The summer: is there a tournament with his nation in it, and is he going? */
export function summerCall(state) {
  if (state.pc.cup || state.pc.summerDone === state.currentSeason) return state;
  const st = nationStanding(state), year = summerYear(state.currentSeason);
  let s = setPc(state, { summerDone: state.currentSeason });
  if (!st.nation) return s;
  for (const key of tournamentsForYear(year)) {
    if (TOURNAMENTS[key].kind !== "nations" || (state.tournamentHistory || []).some((h) => h.key === key && h.year === year)) continue;
    const T = openEdition(state, key, year), id = nationId(st.nation.name);
    if (!T || !T.entrants.some((e) => e.id === id)) continue;
    const name = tournamentName(key, year, state.realNames !== false);
    if (!st.called) return setPc(s, post(s.pc, s, "National team", `${st.nation.name} go to the ${name} without ${s.pc.short}.`, "bad"));
    s = { ...s, pc: { ...post(s.pc, s, "National team", `${s.pc.short} is in the ${st.nation.name} squad for the ${name}!`, "good"), cup: { ...T, userId: id } } };
    return pcMail(s, { id: `pc_cup_${T.id}`, subject: `${name}: you're going`, body: `The coach has read out the names and yours was among them. ${st.nation.name} play in group ${String.fromCharCode(65 + T.groups.findIndex((g) => g.includes(id)))}. The first match is next.`, type: "cup" });
  }
  return s;
}

/** The next match for his country: { match, teams, day, title, sub, home } or null. */
export function nationTie(state) {
  const pc = state.pc, st = nationStanding(state);
  if (!st.nation) return null;
  const me = myPlayer(state), id = nationId(st.nation.name);
  const day = me?.injured > 0 ? { slot: "out", why: "Injured", gap: -9 } : st.starter || roll(state.currentSeason, pc.cup?.round || state.currentWeek, "nat") < 0.35 + st.gap * 0.12 ? { slot: "start", why: st.gap > 8 ? "The team is built around him" : "In the starting eleven", gap: st.gap, role: pc.role } : { slot: "bench", minute: 58 + Math.floor(roll(state.currentWeek, "natmin") * 18), why: "On the bench", gap: st.gap, role: pc.role };
  if (pc.cup) {
    const T = pc.cup, m = T.matches.find((x) => x.week === T.round && !x.played && (x.homeTeam === id || x.awayTeam === id));
    if (!m) return null;
    const opp = T.entrants.find((e) => e.id === (m.homeTeam === id ? m.awayTeam : m.homeTeam));
    return { cup: true, match: m, home: m.homeTeam === id, opp: opp?.name, nation: st.nation, T, day, title: T.name, sub: `${m.stage === "ko" ? m.round : `Group match ${T.round}`} · vs ${opp?.name}` };
  }
  const n = pc.nation?.match;
  if (!n || n.season !== state.currentSeason || n.week !== state.currentWeek) return null;
  const opp = NATION_BY_NAME[n.opp], oid = nationId(n.opp), T = { kind: "nations", entrants: [{ id, name: st.nation.name, nation: st.nation.name, rating: st.nation.level, color: st.nation.color }, { id: oid, name: n.opp, nation: n.opp, rating: opp?.level || 65, color: opp?.color }] };
  return { match: { id: `nat_${n.season}_${n.week}`, homeTeam: n.home ? id : oid, awayTeam: n.home ? oid : id, week: n.week, season: n.season, competition: n.comp, isFriendly: true }, home: n.home, opp: n.opp, nation: st.nation, T, day, title: n.comp, sub: `${n.home ? "vs" : "@"} ${n.opp}` };
}

/** Both elevens for the live match, him included where the coach wants him. */
export function nationTeams(state, tie) {
  const ids = [tie.match.homeTeam, tie.match.awayTeam], mine = nationId(tie.nation.name), me = myPlayer(state), sides = nationSides(state, tie.T, ids);
  const teams = sides.map((t) => {
    if (t.id !== mine) return t;
    const rest = t.players.filter((p) => p.id !== me.id).sort((a, b) => b.overall - a.overall), hero = { ...me, fitness: Math.max(70, me.fitness ?? 90), suspended: 0 };
    // Starting: ahead of whoever has his place; on the bench: behind them
    const same = rest.filter((p) => p.position === hero.position), players = tie.day.slot === "out" ? rest : [hero, ...rest];
    return { ...t, players, heroSame: same.length };
  });
  return { home: teams[0], away: teams[1] };
}

const capped = (state, h) => {
  const n = state.pc.nation || {}, st = h.stats;
  if (!h.played) return state;
  return setNation(state, { caps: (n.caps || 0) + 1, goals: (n.goals || 0) + st.goals, assists: (n.assists || 0) + st.assists, first: n.first || { season: state.currentSeason, opp: h.opponent } });
};

/** After a match for his country. */
export function nationDone(state, h, result) {
  let s = capped(state, h);
  if (!s.pc.cup) return setNation(s, { match: null });
  const T = s.pc.cup, own = { id: result.matchId, homeScore: result.homeScore, awayScore: result.awayScore, events: result.events, lineups: result.lineups, ...(result.aet ? { aet: true } : {}), ...(result.shootout ? { shootout: result.shootout } : {}) };
  return cupOn(s, playEditionRound(s, T, own));
}
function cupOn(state, step) {
  let s = state, { T, final } = step;
  const id = s.pc.cup.userId, still = (t) => t.matches.some((m) => !m.played && (m.homeTeam === id || m.awayTeam === id));
  let guard = 0;
  while (!final && !still(T) && guard++ < 10) ({ T, final } = playEditionRound(s, T, null));
  if (!final) return setPc(s, { cup: { ...T, userId: id } });
  s = closeEdition(s, { ...T, userId: null }, final);
  const h = (s.tournamentHistory || []).find((x) => x.id === T.id), won = h?.winner?.id === id, runner = h?.runnerUp?.id === id;
  const awards = (h?.awards || []).filter((a) => String(a.playerId) === String(s.pc.heroId));
  s = setPc(s, { cup: null, cupResult: { id: T.id, name: T.name, won, runner, winner: h?.winner?.name, awards: awards.map((a) => a.key), year: T.year } });
  if (won) s = setNation(s, { won: (s.pc.nation.won || 0) + 1 });
  if (won) s = setPc(s, { followers: addFans(s.pc, s.pc.followers * 0.35 + 250000) });
  s = setPc(s, post(s.pc, s, "National team", won ? `${s.pc.nationality} are champions! ${s.pc.short} lifts the ${T.name}!` : `${h?.winner?.name} win the ${T.name}.${runner ? ` ${s.pc.nationality} go home with silver.` : ""}`, won ? "good" : "info"));
  return s;
}
/** The rest of the tournament without him (he can't or won't play it). */
export function simCup(state, play) {
  let s = state, n = 0;
  while (s.pc.cup && n++ < 10) s = play(s);
  return s;
}
export const cupGroup = (T) => {
  const tables = groupTables(T), i = T.groups.findIndex((g) => g.includes(T.userId));
  return i >= 0 ? { letter: String.fromCharCode(65 + i), table: tables[i] } : null;
};
