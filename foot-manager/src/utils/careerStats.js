/**
 * careerStats.js — the bookkeeping behind a player's Career tab.
 *
 * Per-club, per-competition season lines
 * ──────────────────────────────────────
 * `player.statistics[season]` holds one aggregate for the whole season. On top
 * of it every match also folds a few headline numbers into
 * `player.compStats[season]`, one line per (club, competition):
 *
 *   { t, k, n, ap, g, a, rs, rc, cs, gc, mp, tk, yc, red, motm, sv }
 *     t   club id the player was registered with
 *     k   competition kind: L league · C domestic cup · E Europe · P play-off
 *     n   competition name ("Premier League", "FA Cup", …)
 *     ap  appearances · g goals · a assists · mp minutes
 *     rs  sum of match ratings × 10 (integer) · rc rated matches
 *     cs  clean sheets · gc goals conceded · tk tackles and interceptions
 *     yc yellow · red red cards · motm man of the match · sv saves
 *
 * What he did for one club in a season: clubSeasons / clubSeasonCard (the
 * aggregate goes with him when he moves, so it can't tell).
 *
 * Only non-zero fields are written and only players who actually appeared
 * get a line, so the save stays small. A player who moves mid-season keeps
 * his old club's lines and starts new ones for his new club.
 *
 * Players of other world leagues
 * ──────────────────────────────
 * Clubs outside the manager's league are only simulated as table rows
 * (world.js), so their players have no match-by-match stats. Their season
 * figures are estimated from the player's quality and his club's results in
 * that league's table (`worldSeasonLine` — the same model the Golden Ball race
 * uses for those leagues). When such a player is signed, the estimate for every
 * season he spent at his old club (this season up to the day of the move) is
 * written into his compStats as league lines flagged `est: 1` with the league
 * key in `lk`. Final world tables are archived per season in
 * `state.worldTables` (seasonClose.js) so past seasons use the real table.
 *
 * Goalkeeper attributes
 * ─────────────────────
 * Keepers carry DIV/HAN/KIC/REF/POS (+ sprint speed) from the database in
 * `detailedAttrs`; `goalkeeperAttributes` shifts them with the keeper's
 * current overall so growth and decline show, and derives believable values
 * for generated keepers that have none.
 */
import { teamById } from "./teamLookup";
import { hashStr } from "./fictional";
import { seeded } from "./sim";
import { worldPoolReady, worldPlayerLines } from "./worldSim";
import { withAlumni } from "./leagueAlumni";

export const COMP_KIND_ORDER = { L: 0, P: 1, C: 2, E: 3, X: 4 };
export const COMP_KIND_LABEL = { L: "League", P: "Play-offs", C: "Cup", E: "Europe", X: "Other" };

// The stat payloads that feed a competition line
const TRACKED = new Set([
  "appearance",
  "substitute_appearance",
  "goal",
  "assist",
  "match_rating",
  "clean_sheet",
  "goals_conceded",
  "minutes_played",
  "successful_tackle",
  "interception",
  "yellow_card",
  "red_card",
  "motm",
  "save",
]);

/** Competition a fixture belongs to: kind + display name. */
export function compOfMatch(match, leagueName) {
  const league = leagueName || "League";
  if (!match) return { k: "L", n: league };
  if (match.isEuro) return { k: "E", n: match.competition || "Europe" };
  if (match.isPlayoff) return { k: "P", n: match.competition || "Play-offs" };
  if (match.isCup) return { k: "C", n: match.competition || "Cup" };
  return { k: "L", n: league };
}

/** The fixtures a stat batch refers to, in one pass over the match list. */
export function matchIndex(matches, payloads) {
  const ids = new Set();
  for (const p of payloads || []) if (p && p.matchId != null) ids.add(p.matchId);
  const out = new Map();
  if (!ids.size) return out;
  for (const m of matches || []) if (ids.has(m.id)) out.set(m.id, m);
  return out;
}

const bump = (line, key, n) => {
  if (!n) return;
  line[key] = (line[key] || 0) + n;
};

/**
 * Fold one player's stat payloads (all from the same season) into his
 * compStats. Returns the original object when nothing tracked was in the batch.
 */
export function addCompStats(compStats, season, teamId, payloads, matchById, leagueName) {
  let lines = null;
  for (const p of appearanceFirst(payloads || [])) {
    if (!p || !TRACKED.has(p.statType)) continue;
    if (!lines) lines = ((compStats && compStats[season]) || []).map((l) => ({ ...l }));
    const { k, n } = compOfMatch(matchById ? matchById.get(p.matchId) : null, leagueName);
    let line = lines.find((l) => String(l.t) === String(teamId) && l.k === k && l.n === n);
    if (!line) {
      // Only an appearance opens a line, so non-playing squad members never get one
      if (p.statType !== "appearance" && p.statType !== "substitute_appearance") continue;
      line = { t: teamId, k, n };
      lines.push(line);
    }
    switch (p.statType) {
      case "appearance":
      case "substitute_appearance":
        bump(line, "ap", 1);
        break;
      case "goal":
        bump(line, "g", 1);
        break;
      case "assist":
        bump(line, "a", 1);
        break;
      case "match_rating":
        bump(line, "rs", Math.round((p.rating || 6) * 10));
        bump(line, "rc", 1);
        break;
      case "clean_sheet":
        bump(line, "cs", 1);
        break;
      case "goals_conceded":
        bump(line, "gc", p.goals || 0);
        break;
      case "minutes_played":
        bump(line, "mp", p.minutes || 0);
        break;
      case "successful_tackle":
      case "interception":
        bump(line, "tk", 1);
        break;
      case "yellow_card":
        bump(line, "yc", 1);
        break;
      case "red_card":
        bump(line, "red", 1);
        break;
      case "motm":
        bump(line, "motm", 1);
        break;
      case "save":
        bump(line, "sv", 1);
        break;
    }
  }
  if (!lines) return compStats;
  return { ...(compStats || {}), [season]: lines };
}

/**
 * A player's figures in LEAGUE matches only this season (the league stats
 * boards and the league awards: cup, European and play-off games don't
 * count). Summed from his compStats league lines (every club he played for
 * in the league; estimated lines from other leagues excluded). `tackles`
 * holds tackles + interceptions. Saves from before compStats fall back to the
 * whole-season aggregate; lines recorded before tackles were tracked per
 * competition get the league share of the season's tackles.
 */
export function leagueSeasonStats(player, season) {
  return compSeasonStats(player, season, "L");
}

/**
 * A player's season figures in one group of competitions: kinds is a string
 * of compStats kinds ("L" league, "C" domestic cups, "E" Europe, "P"
 * play-offs, "X" other) — "CP" for cups and play-offs — or "all" for the
 * whole-season aggregate. Same shape as leagueSeasonStats.
 */
const seasonAggregate = (st) => ({
  appearances: st.appearances || 0,
  goals: st.goals || 0,
  assists: st.assists || 0,
  cleanSheets: st.cleanSheets || 0,
  matchRating: st.matchRating || 0,
  matchRatingCount: st.matchRatingCount || 0,
  tackles: (st.tackles || 0) + (st.interceptions || 0),
});

export function compSeasonStats(player, season, kinds = "L") {
  const st = player?.statistics?.[season] || null;
  const lines = player?.compStats?.[season];
  // The whole-season aggregate: "all", or saves from before per-competition
  // lines (everything there counts as league play)
  if (kinds === "all" || !lines) return st && (kinds === "all" || kinds.includes("L")) ? seasonAggregate(st) : null;
  const out = { appearances: 0, goals: 0, assists: 0, cleanSheets: 0, matchRating: 0, matchRatingCount: 0, tackles: 0 };
  let allApps = 0;
  let tracked = false;
  for (const l of lines) {
    if (l.est) continue;
    allApps += l.ap || 0;
    if ("tk" in l) tracked = true;
    if (!kinds.includes(l.k)) continue;
    out.appearances += l.ap || 0;
    out.goals += l.g || 0;
    out.assists += l.a || 0;
    out.cleanSheets += l.cs || 0;
    out.matchRating += (l.rs || 0) / 10;
    out.matchRatingCount += l.rc || 0;
    out.tackles += l.tk || 0;
  }
  if (!tracked && st && allApps > 0) out.tackles = Math.round((((st.tackles || 0) + (st.interceptions || 0)) * out.appearances) / allApps);
  return out;
}

/**
 * Saves from before per-competition lines: rebuild this season's compStats
 * from each player's match log (every logged stat carries its matchId, and
 * the season's fixtures say which competition each one was), so the league
 * boards and awards can still leave cup and European games out. Lines go to
 * the player's current club. Players that already have lines are untouched.
 */
export function backfillCompStats(teams, season, matches, leagueName) {
  let idx = null;
  return (teams || []).map((t) => {
    let changed = false;
    const players = (t.players || []).map((p) => {
      if (p?.compStats?.[season]) return p;
      const log = p?.statistics?.[season]?.matches;
      if (!log?.length) return p;
      if (!idx) idx = new Map((matches || []).map((m) => [m.id, m]));
      const cs = addCompStats(p.compStats, season, t.id, log, idx, leagueName);
      if (cs === p.compStats) return p;
      changed = true;
      return { ...p, compStats: cs };
    });
    return changed ? { ...t, players } : t;
  });
}

/** Order payloads so an appearance always precedes the stats it opens a line for. */
export function appearanceFirst(payloads) {
  const isApp = (p) => p && (p.statType === "appearance" || p.statType === "substitute_appearance");
  return [...payloads.filter(isApp), ...payloads.filter((p) => !isApp(p))];
}

/** The club a player was with at the end of `season` (from his team history). */
export function clubAtSeason(player, season) {
  const s = Number(season);
  let best = null;
  for (const h of player?.teamHistory || []) {
    const start = h.startSeason ?? 1;
    if (start > s) continue;
    if (h.endSeason != null && h.endSeason < s) continue;
    if (
      !best ||
      start > (best.startSeason ?? 1) ||
      (start === (best.startSeason ?? 1) && (h.startWeek ?? 1) >= (best.startWeek ?? 1))
    )
      best = h;
  }
  return best ? best.teamId : player?.teamId;
}

/** Display data (name, colour, logo) for a club id, live or historical. */
export function clubDisplay(state, teamId, player) {
  const live = teamById(state, teamId);
  const hist = [...(player?.teamHistory || [])].reverse().find((h) => String(h.teamId) === String(teamId));
  return {
    id: teamId,
    name: live?.displayName || live?.name || hist?.teamName || player?.teamName || "Unknown club",
    color: live?.teamColor || hist?.teamColor || "",
    logo: live?.teamLogoUrl || hist?.teamLogoUrl || "",
  };
}

/**
 * The other side of a fixture for a club, resolved from the whole world (the
 * league, European / cup guests, every simulated club), falling back to the
 * name stored on the player's appearance log entry when it was recorded.
 *   { isHome, id, name, color, logo }
 */
export function matchOpponent(state, match, teamId, logEntry) {
  const isHome = String(match?.homeTeam) === String(teamId);
  const id = isHome ? match?.awayTeam : match?.homeTeam;
  const t = teamById(state, id);
  return {
    isHome,
    id,
    name: t?.displayName || t?.name || logEntry?.vs || "Unknown",
    color: t?.teamColor || logEntry?.vsC || "",
    logo: t?.teamLogoUrl || "",
  };
}

const FIELDS = ["ap", "g", "a", "rs", "rc", "cs", "gc", "mp"];
const sumLines = (lines) => {
  const out = {};
  FIELDS.forEach((f) => (out[f] = 0));
  lines.forEach((l) => FIELDS.forEach((f) => (out[f] += l[f] || 0)));
  return out;
};

/** A compStats-style line built from a season aggregate. */
const lineFromAggregate = (agg) => ({
  ap: agg.appearances || 0,
  g: agg.goals || 0,
  a: agg.assists || 0,
  rs: Math.round((agg.matchRating || 0) * 10),
  rc: agg.matchRatingCount || 0,
  cs: agg.cleanSheets || 0,
  gc: agg.goalsAgainst || 0,
  mp: agg.minutesPlayed || 0,
});

/** Rating average of a line (or null when unrated). */
export const lineRating = (l) => (l && l.rc > 0 ? l.rs / 10 / l.rc : null);

/**
 * Season rows for the Career tab, newest first: one row per club per season
 * with totals and the per-competition breakdown.
 *   [{ key, season, teamId, totals, comps: [{ k, n, ...line }] }]
 * Seasons recorded before competition tracking (old saves) fall back to the
 * season aggregate, credited to the club he was with that season.
 */
export function careerSeasonRows(player) {
  const stats = player?.statistics || {};
  const comp = player?.compStats || {};
  const seasons = [...new Set([...Object.keys(stats), ...Object.keys(comp)])]
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a);
  const rows = [];
  for (const season of seasons) {
    const lines = comp[season] || [];
    const clubs = new Map();
    lines.forEach((l) => {
      const key = String(l.t);
      if (!clubs.has(key)) clubs.set(key, { teamId: l.t, comps: [] });
      clubs.get(key).comps.push({ ...l });
    });
    // Matches the aggregate counted but no line did (save from before tracking).
    // Estimated lines (other leagues) are never part of the aggregate.
    // (a summer tournament laid over the season by tournamentView is country
    // stats, not a club's: Country Stats shows it)
    // (nor is a world player's season card, built from the very lines shown here)
    const agg = stats[season]?.intl || stats[season]?.worldSim ? null : stats[season];
    if (agg) {
      const tracked = sumLines(lines.filter((l) => !l.est));
      const whole = lineFromAggregate(agg);
      const rest = {};
      FIELDS.forEach((f) => (rest[f] = Math.max(0, whole[f] - tracked[f])));
      if (rest.ap > 0 || (!lines.length && clubs.size === 0)) {
        const tid = clubAtSeason(player, season);
        const key = String(tid);
        if (!clubs.has(key)) clubs.set(key, { teamId: tid, comps: [] });
        clubs.get(key).comps.push({ t: tid, k: "X", n: lines.length ? "Other matches" : "All competitions", ...rest });
      }
    }
    // Latest club first within the season
    [...clubs.values()].reverse().forEach((c) => {
      c.comps.sort((a, b) => (COMP_KIND_ORDER[a.k] ?? 9) - (COMP_KIND_ORDER[b.k] ?? 9));
      rows.push({ key: `${season}_${c.teamId}`, season, teamId: c.teamId, totals: sumLines(c.comps), comps: c.comps });
    });
  }
  return rows;
}

/**
 * The season card of a player signed this season from a club of another
 * league: his own aggregate plus the estimated lines of his old club(s)
 * (cupSim.withFormerClubGames), so it reads as it did before he joined. A
 * world player's own card (worldSim) and seasons without such lines are as
 * they are.
 */
export function seasonCardWithFormer(player, season) {
  const agg = player?.statistics?.[season];
  if (agg?.worldSim || agg?.intl) return agg;
  const est = (player?.compStats?.[season] || []).filter((l) => l.est && l.ap > 0);
  if (!est.length) return agg;
  const t = sumLines(est);
  const base = agg || { appearances: 0, goals: 0, assists: 0, matchRating: 0, matchRatingCount: 0, cleanSheets: 0, goalsAgainst: 0, minutesPlayed: 0, motm: 0, yellowCards: 0, redCards: 0, matches: [] };
  return {
    ...base,
    appearances: (base.appearances || 0) + t.ap,
    goals: (base.goals || 0) + t.g,
    assists: (base.assists || 0) + t.a,
    matchRating: (base.matchRating || 0) + t.rs / 10,
    matchRatingCount: (base.matchRatingCount || 0) + t.rc,
    cleanSheets: (base.cleanSheets || 0) + t.cs,
    goalsAgainst: (base.goalsAgainst || 0) + t.gc,
    minutesPlayed: (base.minutesPlayed || 0) + t.mp,
    motm: (base.motm || 0) + est.reduce((n, l) => n + (l.motm || 0), 0),
    yellowCards: (base.yellowCards || 0) + est.reduce((n, l) => n + (l.yc || 0), 0),
    redCards: (base.redCards || 0) + est.reduce((n, l) => n + (l.red || 0), 0),
  };
}

/**
 * Totals of the estimated lines (spells at simulated clubs of other leagues
 * before he joined), to add to the totals of his simulated matches.
 */
export function estimatedTotals(player) {
  const lines = [];
  for (const ls of Object.values(player?.compStats || {})) for (const l of ls || []) if (l.est) lines.push(l);
  return sumLines(lines);
}

/**
 * A player's spells (one per club) in `season`, from the simulated matches
 * only (estimated other-league lines excluded): [{ teamId, ap, g, a, rs, rc, cs, mp }].
 * Matches the aggregate counted but no line did go to `currentTeamId`.
 */
export function seasonSpells(player, season, currentTeamId) {
  const lines = (player?.compStats?.[season] || []).filter((l) => !l.est);
  const by = new Map();
  for (const l of lines) {
    const key = String(l.t);
    if (!by.has(key)) by.set(key, { teamId: l.t, lines: [] });
    by.get(key).lines.push(l);
  }
  const spells = [...by.values()].map((s) => ({ teamId: s.teamId, ...sumLines(s.lines) }));
  const agg = player?.statistics?.[season];
  if (agg) {
    const whole = lineFromAggregate(agg);
    const tracked = sumLines(spells);
    const rest = {};
    FIELDS.forEach((f) => (rest[f] = Math.max(0, whole[f] - tracked[f])));
    if (rest.ap > 0) {
      const tid = currentTeamId ?? player?.teamId;
      let cur = spells.find((s) => String(s.teamId) === String(tid));
      if (!cur) {
        cur = { teamId: tid, ...sumLines([]) };
        spells.push(cur);
      }
      FIELDS.forEach((f) => (cur[f] += rest[f]));
    }
  }
  return spells.filter((s) => s.ap > 0);
}

/**
 * A season club by club, the one he's at first: [{ teamId, now, card }] with
 * `card` in the shape of a season aggregate. Estimated lines (a club of
 * another league he came from) are clubs like any other here. Null when the
 * aggregate isn't a club season at all (a tournament's, a world player's own
 * card, a nation's squad).
 */
export function clubSeasons(player, season, teamId) {
  const agg = player?.statistics?.[season], here = String(teamId);
  if (teamId == null || agg?.intl || agg?.worldSim) return null;
  const lines = player?.compStats?.[season] || [];
  const hist = player?.teamHistory || [];
  const last = hist[hist.length - 1];
  // (a squad he isn't registered with, like his country's: the season as it is)
  if (last && String(last.teamId) !== here && !lines.some((l) => String(l.t) === here)) return null;
  const spells = seasonSpells(player, season, teamId);
  for (const l of lines) {
    if (!l.est || !(l.ap > 0)) continue;
    const s = sumLines([l]);
    const same = spells.find((x) => String(x.teamId) === String(l.t));
    if (same) FIELDS.forEach((f) => (same[f] += s[f]));
    else spells.unshift({ teamId: l.t, ...s });
  }
  if (!spells.some((s) => String(s.teamId) === here)) spells.push({ teamId, ...sumLines([]) });
  const own = lines.filter((l) => !l.est);
  const total = (list, f) => list.reduce((n, l) => n + (l[f] || 0), 0);
  const joined = last && String(last.teamId) === here && last.startSeason === Number(season) ? last.startWeek || 1 : 0;
  // Cards, saves and man of the match per club: from the lines, or for games
  // from before the lines had them from his match log (his weeks at this club)
  const more = (f, stat, all, club) => {
    const mine = total(lines.filter((l) => String(l.t) === club), f);
    if (total(own, f) >= all) return mine;
    if (!stat) return club === here ? Math.max(mine, all - total(own.filter((l) => String(l.t) !== here), f)) : mine;
    const since = (agg.matches || []).filter((e) => e.statType === stat && (e.week || 0) >= joined).length;
    return club === here ? Math.max(mine, Math.min(all, since)) : mine || (spells.filter((s) => String(s.teamId) !== here).length === 1 ? all - Math.min(all, since) : 0);
  };
  const out = spells.map((s) => {
    const club = String(s.teamId);
    return {
      teamId: s.teamId,
      now: club === here,
      card: {
        appearances: s.ap,
        goals: s.g,
        assists: s.a,
        matchRating: s.rs / 10,
        matchRatingCount: s.rc,
        cleanSheets: s.cs,
        goalsAgainst: s.gc,
        minutesPlayed: s.mp,
        motm: more("motm", null, agg?.motm || 0, club),
        yellowCards: more("yc", "yellow_card", agg?.yellowCards || 0, club),
        redCards: more("red", "red_card", agg?.redCards || 0, club),
        saves: more("sv", "save", agg?.saves || 0, club),
      },
    };
  });
  return [...out.filter((x) => x.now), ...out.filter((x) => !x.now).reverse()];
}

/**
 * This season's card of a player for one club: the aggregate itself when it's
 * the only one he has played for, else what he did there. (Squad lists, the
 * pitch view, the player screen.)
 */
export function clubSeasonCard(player, season, teamId) {
  const agg = player?.statistics?.[season];
  const list = clubSeasons(player, season, teamId);
  if (!list || list.length < 2) return agg;
  return { ...list[0].card, club: list[0].teamId, matches: agg?.matches || [] };
}

// ── Players of other world leagues ──────────────────────────────────────────

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The world league a club plays in this season (key) or null. */
export function worldLeagueOf(world, clubId) {
  const id = String(clubId);
  for (const [k, lg] of Object.entries(world?.leagues || {})) if ((lg.teams || []).some((x) => String(x) === id)) return k;
  return null;
}

/**
 * Estimated season line of a player at a simulated world club, from his
 * quality and his club's table row ({ p, pts, ga }). Stars (a club's award
 * stars) are regulars; others play by how they compare with the club's level.
 * The random draws are seeded exactly as the Golden Ball race always seeded
 * them, so a star's figures here match his line in that race.
 * @returns {{ apps, goals, assists, avg, cs, gc, mp, minApps } | null}
 */
export function worldSeasonLine({ season, key, playerId, overall, position, row, clubRating, star }) {
  if (!row || !(row.p > 0)) return null;
  const r = seeded(hashStr(`${season}|gb|${key}|${playerId}`));
  const ovr = overall || 70;
  const ppg = (row.pts || 0) / row.p;
  let apps;
  if (star) apps = Math.max(1, Math.round(row.p * (0.78 + r() * 0.17)));
  else {
    const share = clampN(0.55 + (ovr - (clubRating ?? ovr)) * 0.05, 0.08, 0.9);
    apps = Math.min(row.p, Math.round(row.p * share * (0.85 + r() * 0.25)));
  }
  const edge = Math.max(0, ovr - 62);
  const form = (0.75 + ppg * 0.2) * (0.8 + r() * 0.4);
  const gpa = { FWD: 0.019, MID: 0.008, DEF: 0.0025 }[position] || 0;
  const apa = { FWD: 0.008, MID: 0.011, DEF: 0.004 }[position] || 0;
  const avg = clampN(6.25 + (ovr - 72) * 0.055 + (ppg - 1.35) * 0.35 + (r() - 0.5) * 0.3, 5.8, 8.4);
  const gapg = (row.ga || 0) / row.p;
  const gk = position === "GK";
  return {
    apps,
    goals: Math.round(apps * edge * gpa * form),
    assists: Math.round(apps * edge * apa * form),
    avg,
    cs: gk ? Math.round(apps * clampN(0.5 - gapg * 0.22, 0.05, 0.5)) : 0,
    gc: gk ? Math.round(apps * gapg) : 0,
    mp: Math.round(apps * (star ? 84 : 76)),
    minApps: Math.round(row.p * 0.45),
  };
}

/** A worldSeasonLine as a compStats line (flagged as an estimate). */
export function estLine(teamId, key, leagueName, w) {
  const line = { t: teamId, k: "L", n: leagueName || "League", est: 1, lk: key };
  const put = (f, v) => {
    if (v) line[f] = v;
  };
  put("ap", w.apps);
  put("g", w.goals);
  put("a", w.assists);
  put("rs", Math.round(w.avg * 10 * w.apps));
  put("rc", w.apps);
  put("cs", w.cs);
  put("gc", w.gc);
  put("mp", w.mp);
  return line;
}

/** Club's award-star entry for this player (world.stars), if he is one. */
const starOf = (world, clubId, playerId) =>
  (world?.stars?.byTeam?.[String(clubId)] || []).find((x) => String(x.id) === String(playerId)) || null;

/** Table row of a club in an archived season: { key, p, pts, ga, rating } or null. */
export function archivedRow(state, season, clubId) {
  const a = state?.worldTables?.[season]?.[String(clubId)];
  if (!Array.isArray(a)) return null;
  return { key: a[0], p: a[1] || 0, pts: a[2] || 0, ga: a[3] || 0, rating: a[4] };
}

/**
 * A full-season row estimated from the club's rating against its league's
 * average (seasons played before tables were archived).
 */
function estimatedRow(world, key, clubId) {
  const lg = world?.leagues?.[key];
  const ids = lg?.teams || [];
  if (!ids.length) return null;
  const rating = world.teams?.[String(clubId)]?.rating ?? 65;
  const mean = ids.reduce((s, id) => s + (world.teams?.[id]?.rating ?? 65), 0) / ids.length;
  const n = ids.length;
  const p = Math.max(1, 2 * ((n % 2 ? n + 1 : n) - 1));
  const ppg = clampN(1.37 + (rating - mean) * 0.11, 0.45, 2.55);
  const gapg = clampN(1.35 - (rating - mean) * 0.07, 0.5, 2.4);
  return { p, pts: Math.round(ppg * p), ga: Math.round(gapg * p), rating };
}

/**
 * Estimated league lines (compStats shape) for a player who has spent his
 * career so far at the simulated world club `clubId`: every season from the
 * start of his spell there to the current one (this season up to today).
 * @returns {{ [season]: line[] }} only seasons with appearances
 */
export function worldCareerLines(state, player, clubId) {
  const world = state?.world;
  const cid = String(clubId);
  const club = world?.teams?.[cid];
  if (!club || !player) return {};
  const cur = state.currentSeason || world.season || 1;
  const spell = [...(player.teamHistory || [])].reverse().find((h) => String(h.teamId) === cid);
  const from = Math.max(1, spell?.startSeason ?? 1);
  const nowKey = worldLeagueOf(world, cid);
  const out = {};
  for (let s = from; s <= cur; s++) {
    // Not before he was 16
    if ((player.age || 25) - (cur - s) < 16) continue;
    let key;
    let row;
    let rating = club.rating;
    if (s === cur) {
      key = nowKey;
      row = key ? world.leagues[key]?.table?.[cid] : null;
    } else {
      const a = archivedRow(state, s, cid);
      if (a) {
        key = a.key;
        row = a;
        if (a.rating != null) rating = a.rating;
      } else {
        key = nowKey;
        row = key ? estimatedRow(world, key, cid) : null;
      }
    }
    if (!key || !row) continue;
    const star = starOf(world, cid, player.id);
    const w = worldSeasonLine({
      season: s,
      key,
      playerId: player.id,
      overall: star?.overall || player.overall,
      position: star?.position || player.position,
      row,
      clubRating: rating,
      star: !!star,
    });
    if (!w || !(w.apps > 0)) continue;
    out[s] = [estLine(cid, key, world.meta?.[key]?.name, w)];
  }
  return out;
}

/**
 * Give a player signed from a simulated world club his record there: the
 * estimated lines are merged into compStats (seasons that already have a line
 * for that club are left alone, so a second signing never doubles them).
 */
export function withWorldHistory(state, player, clubId) {
  // Back in the league after a spell away: his seasons here before (leagueAlumni.js)
  if (player) player = withAlumni(state, player);
  if (!player || clubId == null || !state?.world?.teams?.[String(clubId)]) return player;
  // A club of the manager's league has real stats, never estimates
  if ((state.teams || []).some((t) => !t.guest && String(t.id) === String(clubId))) return player;
  if (worldLeagueOf(state.world, clubId) === state.world.userLeague) return player;
  // His real simulated matches there (worldSim.js) once the player pool is in;
  // until then the per-player estimate
  const sim = worldPoolReady() ? worldPlayerLines(state, player) : null;
  const add = sim && Object.keys(sim).length ? sim : worldCareerLines(state, player, clubId);
  const seasons = Object.keys(add);
  if (!seasons.length) return player;
  const compStats = { ...(player.compStats || {}) };
  let changed = false;
  for (const s of seasons) {
    const have = compStats[s] || [];
    if (have.some((l) => String(l.t) === String(clubId))) continue;
    compStats[s] = [...add[s], ...have];
    changed = true;
  }
  return changed ? { ...player, compStats } : player;
}

/**
 * Final tables of every simulated world league, keyed by club, for the
 * season archive: { [clubId]: [leagueKey, played, points, goalsAgainst, rating] }.
 */
export function worldTablesSnapshot(world) {
  const out = {};
  for (const [key, lg] of Object.entries(world?.leagues || {})) {
    if (key === world.userLeague) continue;
    for (const id of lg.teams || []) {
      const row = lg.table?.[id];
      if (!row?.p) continue;
      out[String(id)] = [key, row.p, row.pts, row.ga, world.teams?.[id]?.rating ?? null];
    }
  }
  return out;
}

/**
 * Individual awards grouped by season (newest first), each with the club the
 * player won them at.  [{ key, season, teamId, awards: [{ award, rank }] }]
 */
/**
 * Season awards a player won or was placed in, from the galas' records
 * (state.awardsHistory): [{ season, award, rank, teamId }]. Players outside
 * the career's league (a Golden Ball podium from another league) only have
 * them there; career players' own awards are kept, not doubled.
 */
export function awardsFromHistory(history, player, places = 3) {
  const pid = String(player?.id ?? "");
  if (!pid) return [];
  const have = new Set((player.awards || []).map((a) => `${a.season}|${a.award}`));
  const out = [];
  for (const rec of history || []) {
    for (const [award, list] of Object.entries(rec?.awards || {})) {
      (list || []).slice(0, places).forEach((e, i) => {
        if (String(e?.playerId) !== pid || have.has(`${rec.season}|${award}`)) return;
        out.push({ season: rec.season, award, rank: i + 1, teamId: e.teamId ?? null });
      });
    }
  }
  return out;
}

export function honoursBySeason(player) {
  const groups = new Map();
  for (const a of player?.awards || []) {
    const teamId = a.teamId ?? clubAtSeason(player, a.season);
    const key = `${a.season}_${teamId}`;
    if (!groups.has(key)) groups.set(key, { key, season: a.season, teamId, awards: [] });
    groups.get(key).awards.push(a);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, awards: [...g.awards].sort((x, y) => (x.rank || 9) - (y.rank || 9)) }))
    .sort((a, b) => b.season - a.season);
}

// ── Goalkeepers ─────────────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Six keeper attributes for display: [{ k, full, v, b }].
 * `boosts` are badge boosts (getStatBoosts); the goalkeeping boost lifts the
 * shot-stopping attributes, pace boosts speed and passing boosts kicking.
 */
export function goalkeeperAttributes(player, boosts) {
  const d = player?.detailedAttrs || {};
  const ovr = player?.overall || 50;
  const hasDb = (d.goalkeeping_diving || 0) > 20 && (d.goalkeeping_reflexes || 0) > 20;
  let div, han, kic, ref, pos;
  if (hasDb) {
    div = d.goalkeeping_diving;
    han = d.goalkeeping_handling || div;
    kic = d.goalkeeping_kicking || div - 6;
    ref = d.goalkeeping_reflexes;
    pos = d.goalkeeping_positioning || div;
    // The database values describe him at his original overall; move them
    // with today's overall so development and decline show up here too.
    const implied = div * 0.24 + han * 0.22 + ref * 0.24 + pos * 0.22 + kic * 0.08;
    const shift = Math.round(ovr - implied);
    div += shift;
    han += shift;
    ref += shift;
    pos += shift;
    kic += Math.round(shift * 0.5);
  } else {
    // Generated keeper: stable per-player spread around his overall
    const h = hashStr(String(player?.id || player?.name || "gk"));
    const off = (i, span) => (((h >>> (i * 4)) & 15) % (span * 2 + 1)) - span;
    div = ovr + off(0, 3);
    han = ovr + off(1, 3);
    ref = ovr + 1 + off(2, 3);
    pos = ovr + off(3, 3);
    kic = Math.round(ovr - 8 + ((player?.passing || ovr - 15) - (ovr - 15)) * 0.4 + off(4, 4));
  }
  const accel = d.movement_acceleration || 0;
  const sprint = d.movement_sprint_speed || 0;
  const spd = accel > 0 && sprint > 0 ? Math.round((accel + sprint) / 2) : player?.pace || Math.max(30, ovr - 20);
  const gb = boosts?.goalkeeping || 0;
  const v = (x) => clamp(Math.round(x), 1, 99);
  return [
    { k: "DIV", full: "Diving", v: v(div), b: gb },
    { k: "HAN", full: "Handling", v: v(han), b: gb },
    { k: "KIC", full: "Kicking", v: v(kic), b: boosts?.passing || 0 },
    { k: "REF", full: "Reflexes", v: v(ref), b: gb },
    { k: "SPD", full: "Speed", v: v(spd), b: boosts?.pace || 0 },
    { k: "POS", full: "Positioning", v: v(pos), b: gb },
  ];
}

/** Scouting-band seed key per outfield attribute (keepers use the lower-case code). */
export const ATTR_SCOUT_KEY = { PAC: "pace", SHO: "shooting", PAS: "passing", DEF: "defending", DRI: "dribbling", PHY: "physical" };

/**
 * The six attributes a player is shown with anywhere (player screen, market):
 * keepers get DIV/HAN/KIC/REF/SPD/POS, everyone else PAC/SHO/PAS/DEF/DRI/PHY.
 * Each row also carries `key`, the seed for scouting.js bands, so the same
 * player shows the same "62–70" band on every screen.
 */
export function faceAttributes(player, boosts) {
  const rows = player?.position === "GK" ? goalkeeperAttributes(player, boosts) : outfieldAttributes(player || {}, boosts);
  return rows.map((a) => ({ ...a, key: ATTR_SCOUT_KEY[a.k] || a.k.toLowerCase() }));
}

/** The six outfield attributes in the same shape. */
export function outfieldAttributes(player, boosts) {
  return [
    { k: "PAC", full: "Pace", v: player.pace, b: boosts?.pace || 0 },
    { k: "SHO", full: "Shooting", v: player.shooting, b: boosts?.shooting || 0 },
    { k: "PAS", full: "Passing", v: player.passing, b: boosts?.passing || 0 },
    { k: "DEF", full: "Defending", v: player.defending, b: boosts?.defending || 0 },
    { k: "DRI", full: "Dribbling", v: player.dribbling, b: boosts?.dribbling || 0 },
    { k: "PHY", full: "Physical", v: player.physical, b: boosts?.physical || 0 },
  ];
}
