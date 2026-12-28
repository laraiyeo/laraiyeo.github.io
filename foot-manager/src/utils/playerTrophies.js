/**
 * playerTrophies.js — the club trophies a player won, on his own record.
 *
 * When a club of the career lifts something — its league title, the domestic
 * cup, a European trophy, a super cup — every player who played for that club
 * in that competition that season gets it in his honours (Player → Career →
 * Honours), with the season and the competition's name. Players who left
 * mid-season keep the medal if they played their part before they went.
 *
 *   state.playerTrophies   { [playerId]: [honour] }
 *     honour: { club: true, key, award, season, name, short, kind, icon,
 *               color, rank: 1, teamId, teamName, teamColor, teamLogo }
 *   state.playerTrophyLog  ["season|kind|clubId|name"] — each win handed out once
 *
 * awardPlayerTrophies(state) is idempotent and runs after every matchday and
 * week, and before the season rolls over (gameState.js).
 * (World Cups and continental tournaments: tournaments.js, tournamentHonours.)
 */
import { leagueRules, leagueOver, leagueChampion } from "./world";
import { EURO_COMPS } from "./competitions";
import { sortStandings } from "./standings";

const str = (v) => (v == null ? "" : String(v));
const norm = (s) => str(s).toLowerCase().replace(/\s+/g, " ").trim();

export const TROPHY_KIND = {
  league: { label: "League title", color: "#FFD166", k: "L" },
  cup: { label: "Domestic cup", color: "#4DA3FF", k: "C" },
  europe: { label: "European trophy", color: "#F5CB25", k: "E" },
  super: { label: "Super cup", color: "#B388FF", k: null },
};

const euroKeyOf = (name) => EURO_COMPS.find((c) => c.test.test(str(name)))?.key || null;

/**
 * The club wins of the current season so far, for clubs of the career:
 * [{ id, season, clubId, name, kind }]
 */
export function seasonClubWins(state) {
  const season = state?.currentSeason;
  if (season == null) return [];
  const out = [];
  const add = (clubId, name, kind) => {
    if (clubId == null || !name) return;
    out.push({ id: `${season}|${kind}|${str(clubId)}|${norm(name)}`, season, clubId: str(clubId), name, kind });
  };
  // The league: once every league game of the season is played
  const lm = (state.matches || []).filter((m) => !m.isCup && !m.isEuro && !m.isFriendly && !m.isPlayoff && (m.season ?? season) === season);
  const titleCup = state.world?.userLeague ? leagueRules(state, state.world.userLeague).title : null;
  if (titleCup) {
    // Decided by play-offs (MLS Cup): the winner's players, once it is
    const champion = leagueOver(state) ? leagueChampion(state, state.world.userLeague) : null;
    if (champion) add(champion, titleCup.name, "cup");
  } else if (lm.length && lm.every((m) => m.played) && leagueOver(state)) {
    const top = sortStandings((state.league || []).filter(Boolean))[0];
    const leagueName = state.world?.meta?.[state.world?.userLeague]?.name || state.leagueData?.leagueName || "League";
    if (top) add(top.teamId, `${leagueName}`, "league");
  }
  // The domestic cups
  for (const c of [state.cup, state.leagueCup]) if (c?.season === season && c.winner != null) add(c.winner, c.name || "Cup", "cup");
  // European trophies won by a club of the career's league
  const ids = new Set((state.teams || []).map((t) => str(t.id)));
  if (state.world?.europe?.season === season)
    for (const c of Object.values(state.world.europe.comps || {})) {
      if (c?.winner == null || !ids.has(str(c.winner))) continue;
      const def = EURO_COMPS.find((d) => d.key === c.key);
      add(c.winner, def ? (state.realNames === false ? def.fakeFull : def.full) : c.name || c.key, "europe");
    }
  // Whatever else is in a club's cabinet this season (super cups, a European
  // trophy recorded only there)
  for (const t of state.teams || [])
    for (const tr of t.trophies || []) {
      if (tr?.season !== season || !tr.name) continue;
      const kind = /super/i.test(tr.name) ? "super" : euroKeyOf(tr.name) || tr.kind === "europe" ? "europe" : "cup";
      add(t.id, tr.name, kind);
    }
  // (one entry per competition and club)
  const seen = new Set();
  return out.filter((w) => {
    const k = `${w.kind}|${w.clubId}|${w.kind === "europe" ? euroKeyOf(w.name) || norm(w.name) : norm(w.name)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Did `p` play his part in `win`? He has a line for that club in that
 * competition this season with an appearance. Old saves without
 * competition lines: in the squad, with an appearance that season.
 */
export function playedForWin(p, win, teamId) {
  const lines = p?.compStats?.[win.season] || [];
  const forClub = lines.filter((l) => str(l.t) === win.clubId && (l.ap || 0) > 0 && !l.est && !l.sim);
  if (lines.length) {
    const k = TROPHY_KIND[win.kind]?.k;
    if (win.kind === "league") return forClub.some((l) => l.k === "L");
    const byName = forClub.filter((l) => norm(l.n) === norm(win.name) || (win.kind === "europe" && euroKeyOf(l.n) && euroKeyOf(l.n) === euroKeyOf(win.name)));
    if (byName.length) return true;
    // (a super cup or a renamed competition: any line of that kind)
    return k ? forClub.some((l) => l.k === k) : forClub.some((l) => l.k === "C" || l.k === "E");
  }
  return str(teamId) === win.clubId && (p?.statistics?.[win.season]?.appearances || 0) > 0;
}

/** Hand out the season's new club wins to the players who earned them. */
export function awardPlayerTrophies(state) {
  if (!state?.playerTeam) return state;
  const done = new Set(state.playerTrophyLog || []);
  const wins = seasonClubWins(state).filter((w) => !done.has(w.id));
  if (!wins.length) return state;
  const byId = new Map((state.teams || []).map((t) => [str(t.id), t]));
  const trophies = { ...(state.playerTrophies || {}) };
  for (const w of wins) {
    const club = byId.get(w.clubId);
    const def = TROPHY_KIND[w.kind];
    for (const t of state.teams || [])
      for (const p of t.players || []) {
        if (!playedForWin(p, w, t.id)) continue;
        const pid = str(p.id);
        const list = trophies[pid] || [];
        if (list.some((h) => h.key === w.id)) continue;
        trophies[pid] = [
          ...list,
          {
            club: true,
            key: w.id,
            award: `club_${w.kind}`,
            season: w.season,
            kind: w.kind,
            name: w.kind === "league" ? `${w.name} champions` : `${w.name} winner`,
            short: w.kind === "league" ? `${w.name} title` : w.name,
            icon: "trophy",
            color: def.color,
            rank: 1,
            teamId: w.clubId,
            teamName: club?.name || club?.displayName || "",
            teamColor: club?.teamColor || "",
            teamLogo: club?.teamLogoUrl || "",
          },
        ];
      }
    done.add(w.id);
  }
  return { ...state, playerTrophies: trophies, playerTrophyLog: [...done].slice(-400) };
}

/** A player's club trophies, newest first. */
export function playerClubTrophies(state, playerId) {
  return [...(state?.playerTrophies?.[str(playerId)] || [])].sort((a, b) => (b.season || 0) - (a.season || 0));
}
