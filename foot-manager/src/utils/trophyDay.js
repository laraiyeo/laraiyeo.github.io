/**
 * trophyDay.js — did the match just finished win the manager's side something
 * to lift? Compares the career before and after the result went in: a cup, a
 * European or a super cup in the cabinet, a play-off final, a tournament with
 * a national side, or the league on the last day of it. The match screen
 * plays the presentation (engine/scenes.js trophyScene) when it did.
 * Pure (tested in _tests/scenes.js).
 */
import { trophyLook } from "../engine/scenes";
import { sortStandings } from "./standings";
import { leagueRules } from "./world";

const S = (v) => String(v);
const pts = (r) => Number(r?.points ?? r?.pts) || 0;
const EUROPE = /champions league|europa|conference league|elite cup|continental|club world cup|libertadores/i;

/** The league games of the manager's division still to come, by club. */
function gamesLeft(state) {
  const left = {};
  for (const m of state.matches || []) {
    if (m.isCup || m.isEuro || m.isFriendly || m.isPlayoff || m.played) continue;
    if ((m.season ?? state.currentSeason) !== state.currentSeason) continue;
    for (const id of [m.homeTeam, m.awayTeam]) left[S(id)] = (left[S(id)] || 0) + 1;
  }
  return left;
}

/** The manager's club has played its last league game and nobody can go past it. */
export function championsNow(state) {
  const me = S(state.playerTeam), table = sortStandings((state.league || []).filter(Boolean));
  if (table.length < 2 || S(table[0].teamId ?? table[0].id) !== me) return false;
  // The table still splits in two after this round: more games to come
  if (state.leagueFormat?.season === state.currentSeason && state.leagueFormat.splitAt && !state.leagueFormat.splitDone) return false;
  const left = gamesLeft(state);
  if (left[me]) return false;
  // (level on points with a game in hand could still go past on goals)
  return table.slice(1).every((r) => {
    const n = left[S(r.teamId ?? r.id)] || 0;
    return !n || pts(r) + 3 * n < pts(table[0]);
  });
}

/** { name, kind, look } of the trophy `match` won the manager's side, or null. */
export function trophyWon(before, after, match) {
  if (!before || !after || !match || match.isFriendly) return null;
  const of = (name, kind) => ({ name, kind, look: trophyLook(name, kind) });
  // A tournament in charge of a country (or the club, at the Club World Cup)
  const had = new Set((before.tournamentHistory || []).map((h) => `${h.key}|${h.year}`));
  const cup = (after.tournamentHistory || []).find((h) => h?.managed && h.userResult === "Winners" && !had.has(`${h.key}|${h.year}`));
  if (cup) return of(cup.name, "tournament");
  if (S(before.playerTeam) !== S(after.playerTeam)) return null;
  // Something new in the cabinet
  const me = S(after.playerTeam);
  const cabinet = (s) => (s.teams || []).find((t) => S(t.id) === me)?.trophies || [];
  const was = new Set(cabinet(before).map((t) => `${t.season}|${t.name}`));
  const fresh = cabinet(after).find((t) => t?.name && !was.has(`${t.season}|${t.name}`));
  if (fresh) return of(fresh.name, /super|shield/i.test(fresh.name) && !/super ?liga|super ?league/i.test(fresh.name) ? "super" : fresh.kind === "europe" || EUROPE.test(fresh.name) ? "europe" : "cup");
  // A play-off final that sent us up
  const up = (s) => s.playoff?.season === s.currentSeason && (s.playoff.winners || []).some((w) => S(w) === me);
  if (up(after) && !up(before)) return of(after.playoff.name || "Play-offs", "cup");
  // The league, on its last day (one that plays off for the title waits for that)
  if (match.isCup || match.isEuro || match.isPlayoff) return null;
  const key = after.world?.userLeague;
  if (key && leagueRules(after, key).title) return null;
  if (championsNow(after) && !championsNow(before)) return of(after.world?.meta?.[key]?.name || after.leagueData?.leagueName || "League", "league");
  return null;
}
